"""Deterministic WHEN / IF / THEN Automation Rule Engine with loop prevention and execution tracing.

No AI, no probabilistic classification, no autonomous agents.
"""
from __future__ import annotations

import re
import time
from typing import Any, Dict, List, Optional, Set, Tuple

from sqlalchemy.orm import Session

from app.core.security import utcnow
from app.core.url_utils import normalize_url
from app.db.models import (
    AutomationExecution,
    AutomationRule,
    Collection,
    CollectionItem,
    KnowledgeResource,
    ResourceTag,
    Tag,
)

MAX_REGEX_LEN = 200


def _field_value(subject: Dict[str, Any], field: str) -> str:
    val = subject.get(field, "")
    if val is None:
        return ""
    if isinstance(val, list):
        return " ".join(str(x) for x in val)
    return str(val)


def evaluate_condition(subject: Dict[str, Any], cond: Dict[str, Any]) -> Tuple[bool, str]:
    field = str(cond.get("field", "domain")).strip()
    operator = str(cond.get("operator", "contains")).strip()
    expected = str(cond.get("value", "")).strip()
    actual = _field_value(subject, field)
    actual_l = actual.lower()
    expected_l = expected.lower()

    if operator == "equals":
        ok = actual_l == expected_l
    elif operator == "not_equals":
        ok = actual_l != expected_l
    elif operator == "contains":
        ok = expected_l in actual_l if expected_l else False
    elif operator == "not_contains":
        ok = expected_l not in actual_l if expected_l else True
    elif operator == "starts_with":
        ok = actual_l.startswith(expected_l) if expected_l else False
    elif operator == "ends_with":
        ok = actual_l.endswith(expected_l) if expected_l else False
    elif operator == "domain_in":
        allowed = {d.strip().lower() for d in expected.split(",") if d.strip()}
        ok = any(actual_l == d or actual_l.endswith(f".{d}") for d in allowed)
    elif operator == "matches_regex":
        if not expected or len(expected) > MAX_REGEX_LEN:
            return False, f"Invalid regex pattern (empty or > {MAX_REGEX_LEN} chars)"
        try:
            ok = bool(re.search(expected, actual, re.IGNORECASE))
        except re.error as exc:
            return False, f"Regex syntax error: {exc}"
    else:
        return False, f"Unsupported operator '{operator}'"

    status_word = "MATCHED" if ok else "NO MATCH"
    return ok, f"[{status_word}] {field} ({actual!r}) {operator} {expected!r}"


def evaluate_rule(rule_logic: str, conditions: List[Dict[str, Any]], subject: Dict[str, Any]) -> Tuple[bool, List[Dict[str, Any]]]:
    if not conditions:
        return False, [{"passed": False, "explanation": "Rule has no conditions configured."}]

    traces: List[Dict[str, Any]] = []
    results: List[bool] = []
    for cond in conditions:
        passed, explanation = evaluate_condition(subject, cond)
        results.append(passed)
        traces.append({"condition": cond, "passed": passed, "explanation": explanation})

    matched = all(results) if rule_logic.upper() == "ALL" else any(results)
    return matched, traces


def build_subject_from_resource(resource: KnowledgeResource, tag_names: Optional[List[str]] = None) -> Dict[str, Any]:
    norm = normalize_url(resource.url) if resource.url else None
    return {
        "title": resource.title,
        "url": resource.url,
        "normalized_url": resource.normalized_url,
        "domain": resource.domain or (norm.domain if norm else ""),
        "path": norm.path if norm else "",
        "description": resource.description,
        "resource_type": resource.resource_type,
        "reading_status": resource.reading_status,
        "tags": tag_names or [],
    }


def _apply_actions(
    db: Session,
    workspace_id: str,
    resource: KnowledgeResource,
    actions: List[Dict[str, Any]],
) -> List[Dict[str, Any]]:
    applied: List[Dict[str, Any]] = []
    for action in actions:
        kind = str(action.get("type", "")).strip()
        value = str(action.get("value", "")).strip()
        if not kind:
            continue

        if kind == "add_to_collection" and value:
            coll = (
                db.query(Collection)
                .filter(Collection.workspace_id == workspace_id, (Collection.id == value) | (Collection.name == value))
                .first()
            )
            if not coll:
                coll = Collection(
                    workspace_id=workspace_id,
                    owner_user_id=resource.owner_user_id,
                    name=value,
                    description="Created automatically by deterministic automation rule.",
                )
                db.add(coll)
                db.flush()
            existing = (
                db.query(CollectionItem)
                .filter(CollectionItem.collection_id == coll.id, CollectionItem.resource_id == resource.id)
                .first()
            )
            if not existing:
                db.add(CollectionItem(collection_id=coll.id, resource_id=resource.id))
            applied.append({"type": kind, "value": coll.name, "status": "applied"})

        elif kind == "add_tag" and value:
            tag_name = value.lower()
            tag = db.query(Tag).filter(Tag.workspace_id == workspace_id, Tag.name == tag_name).first()
            if not tag:
                tag = Tag(workspace_id=workspace_id, name=tag_name, color="cobalt")
                db.add(tag)
                db.flush()
            existing_link = (
                db.query(ResourceTag)
                .filter(ResourceTag.resource_id == resource.id, ResourceTag.tag_id == tag.id)
                .first()
            )
            if not existing_link:
                db.add(ResourceTag(resource_id=resource.id, tag_id=tag.id))
            applied.append({"type": kind, "value": tag_name, "status": "applied"})

        elif kind == "set_reading_status" and value in {"unread", "in_progress", "completed"}:
            resource.reading_status = value
            applied.append({"type": kind, "value": value, "status": "applied"})

        elif kind == "set_resource_type" and value in {"webpage", "bookmark", "document", "note"}:
            resource.resource_type = value
            applied.append({"type": kind, "value": value, "status": "applied"})

        elif kind == "archive_resource":
            resource.is_archived = True
            applied.append({"type": kind, "value": "true", "status": "applied"})

        elif kind == "pin_resource":
            resource.is_pinned = True
            applied.append({"type": kind, "value": "true", "status": "applied"})

        else:
            applied.append({"type": kind, "value": value, "status": "ignored_unsupported"})

    return applied


def dispatch_automation_event(
    db: Session,
    *,
    workspace_id: str,
    event_type: str,
    resource: KnowledgeResource,
    tag_names: Optional[List[str]] = None,
    depth: int = 0,
    visited_rule_ids: Optional[Set[str]] = None,
) -> List[AutomationExecution]:
    """Evaluate all active rules matching event_type with strict loop prevention (`depth <= 0`)."""
    # Loop prevention: rule mutations never re-trigger automation rules.
    if depth > 0:
        return []

    visited = visited_rule_ids or set()
    rules = (
        db.query(AutomationRule)
        .filter(
            AutomationRule.workspace_id == workspace_id,
            AutomationRule.is_active.is_(True),
            AutomationRule.trigger_event == event_type,
        )
        .all()
    )
    if not rules:
        return []

    subject = build_subject_from_resource(resource, tag_names)
    executions: List[AutomationExecution] = []

    for rule in rules:
        if rule.id in visited:
            continue
        visited.add(rule.id)

        start = time.perf_counter()
        try:
            matched, traces = evaluate_rule(rule.match_logic, rule.conditions_json or [], subject)
            applied: List[Dict[str, Any]] = []
            status = "skipped"
            if matched:
                applied = _apply_actions(db, workspace_id, resource, rule.actions_json or [])
                status = "matched"
                rule.execution_count += 1
                rule.last_executed_at = utcnow()
            duration_ms = round((time.perf_counter() - start) * 1000, 3)
            ev = AutomationExecution(
                workspace_id=workspace_id,
                rule_id=rule.id,
                trigger_event=event_type,
                target_resource_id=resource.id,
                status=status,
                trace_json=traces,
                actions_applied_json=applied,
                duration_ms=duration_ms,
            )
        except Exception as exc:
            duration_ms = round((time.perf_counter() - start) * 1000, 3)
            ev = AutomationExecution(
                workspace_id=workspace_id,
                rule_id=rule.id,
                trigger_event=event_type,
                target_resource_id=resource.id,
                status="failed",
                trace_json=[],
                actions_applied_json=[],
                error_message=str(exc),
                duration_ms=duration_ms,
            )
        db.add(ev)
        executions.append(ev)

    return executions
