from __future__ import annotations

from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field
from sqlalchemy import desc
from sqlalchemy.orm import Session

from app.core.deps import get_active_workspace, get_current_user, require_workspace_access
from app.core.url_utils import normalize_url
from app.db.models import AutomationExecution, AutomationRule, KnowledgeResource, User, Workspace
from app.db.session import get_db
from app.services.audit_service import log_audit
from app.services.automation_engine import dispatch_automation_event, evaluate_rule

router = APIRouter(prefix="/automations", tags=["Deterministic Automation Studio"])


class RuleCreatePayload(BaseModel):
    name: str = Field(min_length=1, max_length=160)
    description: str = ""
    trigger_event: str = "resource.created"
    match_logic: str = "ALL"  # ALL | ANY
    conditions: List[Dict[str, Any]] = Field(min_length=1)
    actions: List[Dict[str, Any]] = Field(min_length=1)
    is_active: bool = True


class RuleUpdatePayload(BaseModel):
    name: Optional[str] = None
    description: Optional[str] = None
    trigger_event: Optional[str] = None
    match_logic: Optional[str] = None
    conditions: Optional[List[Dict[str, Any]]] = None
    actions: Optional[List[Dict[str, Any]]] = None
    is_active: Optional[bool] = None


class DryRunPayload(BaseModel):
    sample_url: str
    sample_title: str = "Sample Page"
    sample_description: str = ""
    sample_tags: List[str] = Field(default_factory=list)


def _serialize_rule(r: AutomationRule) -> Dict[str, Any]:
    return {
        "id": r.id,
        "name": r.name,
        "description": r.description,
        "trigger_event": r.trigger_event,
        "match_logic": r.match_logic,
        "conditions": r.conditions_json or [],
        "actions": r.actions_json or [],
        "is_active": r.is_active,
        "execution_count": r.execution_count,
        "last_executed_at": r.last_executed_at.isoformat() if r.last_executed_at else None,
        "created_at": r.created_at.isoformat(),
    }


@router.get("/rules")
def list_rules(workspace: Workspace = Depends(get_active_workspace), db: Session = Depends(get_db)) -> List[Dict[str, Any]]:
    rules = db.query(AutomationRule).filter(AutomationRule.workspace_id == workspace.id).order_by(desc(AutomationRule.created_at)).all()
    return [_serialize_rule(r) for r in rules]


@router.post("/rules", status_code=status.HTTP_201_CREATED)
def create_rule(
    payload: RuleCreatePayload,
    workspace: Workspace = Depends(get_active_workspace),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Dict[str, Any]:
    require_workspace_access(db, current_user, workspace.id, min_role="member")
    rule = AutomationRule(
        workspace_id=workspace.id,
        created_by_id=current_user.id,
        name=payload.name.strip(),
        description=payload.description.strip(),
        trigger_event=payload.trigger_event,
        match_logic="ANY" if payload.match_logic.upper() == "ANY" else "ALL",
        conditions_json=payload.conditions,
        actions_json=payload.actions,
        is_active=payload.is_active,
    )
    db.add(rule)
    db.flush()
    log_audit(db, action="automation.rule_created", actor_user_id=current_user.id, workspace_id=workspace.id, target_type="rule", target_id=rule.id, detail={"name": rule.name})
    db.commit()
    return _serialize_rule(rule)


@router.patch("/rules/{rule_id}")
def update_rule(
    rule_id: str,
    payload: RuleUpdatePayload,
    workspace: Workspace = Depends(get_active_workspace),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Dict[str, Any]:
    require_workspace_access(db, current_user, workspace.id, min_role="member")
    r = db.query(AutomationRule).filter(AutomationRule.id == rule_id, AutomationRule.workspace_id == workspace.id).first()
    if not r:
        raise HTTPException(status_code=404, detail="Rule not found.")
    if payload.name is not None:
        r.name = payload.name.strip()
    if payload.description is not None:
        r.description = payload.description.strip()
    if payload.trigger_event is not None:
        r.trigger_event = payload.trigger_event
    if payload.match_logic is not None:
        r.match_logic = "ANY" if payload.match_logic.upper() == "ANY" else "ALL"
    if payload.conditions is not None:
        r.conditions_json = payload.conditions
    if payload.actions is not None:
        r.actions_json = payload.actions
    if payload.is_active is not None:
        r.is_active = payload.is_active
    db.commit()
    return _serialize_rule(r)


@router.post("/rules/{rule_id}/test")
def dry_run_rule(
    rule_id: str,
    payload: DryRunPayload,
    workspace: Workspace = Depends(get_active_workspace),
    db: Session = Depends(get_db),
) -> Dict[str, Any]:
    r = db.query(AutomationRule).filter(AutomationRule.id == rule_id, AutomationRule.workspace_id == workspace.id).first()
    if not r:
        raise HTTPException(status_code=404, detail="Rule not found.")
    norm = normalize_url(payload.sample_url)
    subject = {
        "title": payload.sample_title,
        "url": payload.sample_url,
        "normalized_url": norm.normalized_url,
        "domain": norm.domain,
        "path": norm.path,
        "description": payload.sample_description,
        "tags": payload.sample_tags,
    }
    matched, traces = evaluate_rule(r.match_logic, r.conditions_json or [], subject)
    ev = AutomationExecution(
        workspace_id=workspace.id,
        rule_id=r.id,
        trigger_event="dry_run",
        status="dry_run",
        trace_json=traces,
        actions_applied_json=r.actions_json if matched else [],
        duration_ms=0.2,
    )
    db.add(ev)
    db.commit()
    return {"rule_id": r.id, "matched": matched, "normalized_url": norm.normalized_url, "domain": norm.domain, "trace": traces, "would_apply_actions": r.actions_json if matched else []}


@router.post("/rules/{rule_id}/run-manual")
def run_rule_manually(
    rule_id: str,
    workspace: Workspace = Depends(get_active_workspace),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Dict[str, Any]:
    """Run a single rule manually against all non-archived resources in the active workspace."""
    require_workspace_access(db, current_user, workspace.id, min_role="member")
    r = db.query(AutomationRule).filter(AutomationRule.id == rule_id, AutomationRule.workspace_id == workspace.id).first()
    if not r:
        raise HTTPException(status_code=404, detail="Rule not found.")
    resources = db.query(KnowledgeResource).filter(KnowledgeResource.workspace_id == workspace.id, KnowledgeResource.is_archived.is_(False)).all()
    matched_count = 0
    for res in resources:
        was_active = r.is_active
        r.is_active = True
        evs = dispatch_automation_event(db, workspace_id=workspace.id, event_type=r.trigger_event, resource=res)
        r.is_active = was_active
        if any(e.rule_id == r.id and e.status == "matched" for e in evs):
            matched_count += 1
    db.commit()
    return {"rule_id": r.id, "evaluated": len(resources), "matched": matched_count}


@router.get("/executions")
def list_executions(workspace: Workspace = Depends(get_active_workspace), db: Session = Depends(get_db)) -> List[Dict[str, Any]]:
    evs = (
        db.query(AutomationExecution)
        .filter(AutomationExecution.workspace_id == workspace.id)
        .order_by(desc(AutomationExecution.executed_at))
        .limit(60)
        .all()
    )
    rmap = {r.id: r.name for r in db.query(AutomationRule).filter(AutomationRule.workspace_id == workspace.id).all()}
    return [
        {
            "id": e.id,
            "rule_id": e.rule_id,
            "rule_name": rmap.get(e.rule_id, "Deleted rule"),
            "trigger_event": e.trigger_event,
            "target_resource_id": e.target_resource_id,
            "status": e.status,
            "trace": e.trace_json or [],
            "actions_applied": e.actions_applied_json or [],
            "error_message": e.error_message,
            "duration_ms": e.duration_ms,
            "executed_at": e.executed_at.isoformat(),
        }
        for e in evs
    ]


@router.delete("/rules/{rule_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_rule(
    rule_id: str,
    workspace: Workspace = Depends(get_active_workspace),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> None:
    require_workspace_access(db, current_user, workspace.id, min_role="member")
    r = db.query(AutomationRule).filter(AutomationRule.id == rule_id, AutomationRule.workspace_id == workspace.id).first()
    if not r:
        raise HTTPException(status_code=404, detail="Rule not found.")
    db.delete(r)
    db.commit()
