from __future__ import annotations

import json
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, Response
from pydantic import BaseModel, Field
from sqlalchemy import desc
from sqlalchemy.orm import Session

from app.core.deps import get_active_workspace, get_current_user, require_org_role
from app.db.models import (
    AuditEvent,
    AutomationRule,
    BrowserSession,
    Collection,
    KnowledgeResource,
    Organization,
    ResearchProject,
    User,
    Workspace,
)
from app.db.session import get_db
from app.services.audit_service import log_audit

router = APIRouter(prefix="/admin", tags=["Organization Administration"])


class OrgPolicyUpdate(BaseModel):
    name: Optional[str] = None
    description: Optional[str] = None
    data_retention_days: Optional[int] = Field(default=None, ge=30, le=3650)
    allow_external_sharing: Optional[bool] = None
    require_domain_match: Optional[bool] = None
    allowed_email_domain: Optional[str] = None


@router.get("/audit-logs")
def get_audit_logs(
    action: str = Query(default=""),
    limit: int = Query(default=100, ge=1, le=500),
    workspace: Workspace = Depends(get_active_workspace),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> List[Dict[str, Any]]:
    q = db.query(AuditEvent)
    if workspace.organization_id:
        require_org_role(db, current_user, workspace.organization_id, min_role="admin")
        q = q.filter((AuditEvent.organization_id == workspace.organization_id) | (AuditEvent.workspace_id == workspace.id))
    else:
        q = q.filter((AuditEvent.workspace_id == workspace.id) | (AuditEvent.actor_user_id == current_user.id))
    if action.strip():
        q = q.filter(AuditEvent.action.ilike(f"%{action.strip()}%"))
    events = q.order_by(desc(AuditEvent.created_at)).limit(limit).all()
    uids = {e.actor_user_id for e in events if e.actor_user_id}
    umap = {u.id: u.email for u in db.query(User).filter(User.id.in_(uids)).all()} if uids else {}
    return [
        {
            "id": e.id,
            "action": e.action,
            "actor_email": umap.get(e.actor_user_id or "", "system"),
            "target_type": e.target_type,
            "target_id": e.target_id,
            "detail": e.detail_json or {},
            "created_at": e.created_at.isoformat(),
        }
        for e in events
    ]


@router.patch("/organizations/{org_id}/policies")
def update_org_policies(
    org_id: str,
    payload: OrgPolicyUpdate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Dict[str, Any]:
    require_org_role(db, current_user, org_id, min_role="admin")
    org = db.query(Organization).filter(Organization.id == org_id).first()
    if not org:
        raise HTTPException(status_code=404, detail="Organization not found.")
    if payload.name is not None:
        org.name = payload.name.strip()
    if payload.description is not None:
        org.description = payload.description.strip()
    if payload.data_retention_days is not None:
        org.data_retention_days = payload.data_retention_days
    if payload.allow_external_sharing is not None:
        org.allow_external_sharing = payload.allow_external_sharing
    if payload.require_domain_match is not None:
        org.require_domain_match = payload.require_domain_match
    if payload.allowed_email_domain is not None:
        org.allowed_email_domain = payload.allowed_email_domain.strip().lower()
    log_audit(db, action="organization.policies_updated", actor_user_id=current_user.id, organization_id=org.id, target_type="organization", target_id=org.id)
    db.commit()
    return {
        "id": org.id,
        "name": org.name,
        "data_retention_days": org.data_retention_days,
        "allow_external_sharing": org.allow_external_sharing,
        "require_domain_match": org.require_domain_match,
        "allowed_email_domain": org.allowed_email_domain,
    }


@router.get("/export-workspace")
def export_full_workspace(
    workspace: Workspace = Depends(get_active_workspace),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Response:
    ws_id = workspace.id
    resources = db.query(KnowledgeResource).filter(KnowledgeResource.workspace_id == ws_id).all()
    collections = db.query(Collection).filter(Collection.workspace_id == ws_id).all()
    sessions = db.query(BrowserSession).filter(BrowserSession.workspace_id == ws_id).all()
    projects = db.query(ResearchProject).filter(ResearchProject.workspace_id == ws_id).all()
    rules = db.query(AutomationRule).filter(AutomationRule.workspace_id == ws_id).all()

    bundle = {
        "exported_by": current_user.email,
        "workspace": {"id": workspace.id, "name": workspace.name, "kind": workspace.kind},
        "resources": [{"id": r.id, "title": r.title, "url": r.url, "type": r.resource_type, "domain": r.domain, "reading_status": r.reading_status} for r in resources],
        "collections": [{"id": c.id, "name": c.name, "parent_id": c.parent_id, "is_shared": c.is_shared} for c in collections],
        "sessions": [{"id": s.id, "name": s.name, "category": s.category, "tab_count": s.tab_count, "windows": s.windows_manifest_json} for s in sessions],
        "research_projects": [{"id": p.id, "name": p.name, "status": p.status, "description": p.description} for p in projects],
        "automation_rules": [{"id": r.id, "name": r.name, "trigger": r.trigger_event, "conditions": r.conditions_json, "actions": r.actions_json} for r in rules],
    }
    log_audit(db, action="workspace.exported", actor_user_id=current_user.id, workspace_id=ws_id)
    db.commit()
    return Response(
        content=json.dumps(bundle, indent=2),
        media_type="application/json",
        headers={"Content-Disposition": f'attachment; filename="tabzero-export-{workspace.id[:8]}.json"'},
    )
