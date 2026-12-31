"""Audit and real analytics event recording services."""
from __future__ import annotations

from typing import Any, Dict, Optional

from sqlalchemy.orm import Session

from app.db.models import AnalyticsEvent, AuditEvent


def log_audit(
    db: Session,
    *,
    action: str,
    actor_user_id: Optional[str] = None,
    workspace_id: Optional[str] = None,
    organization_id: Optional[str] = None,
    target_type: str = "",
    target_id: str = "",
    detail: Optional[Dict[str, Any]] = None,
) -> AuditEvent:
    ev = AuditEvent(
        workspace_id=workspace_id,
        organization_id=organization_id,
        actor_user_id=actor_user_id,
        action=action,
        target_type=target_type,
        target_id=target_id,
        detail_json=detail or {},
    )
    db.add(ev)
    return ev


def log_analytics(
    db: Session,
    *,
    workspace_id: str,
    event_type: str,
    domain: str = "",
    meta: Optional[Dict[str, Any]] = None,
) -> AnalyticsEvent:
    ev = AnalyticsEvent(
        workspace_id=workspace_id,
        event_type=event_type,
        domain=domain,
        meta_json=meta or {},
    )
    db.add(ev)
    return ev
