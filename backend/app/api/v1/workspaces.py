from __future__ import annotations

from typing import Any, Dict, List

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field
from sqlalchemy import desc
from sqlalchemy.orm import Session

from app.core.deps import get_active_workspace, get_current_user, require_workspace_access
from app.db.models import (
    AuditEvent,
    AutomationRule,
    BrowserSession,
    BrowserTab,
    Collection,
    CollectionItem,
    KnowledgeResource,
    ResearchProject,
    User,
    Workspace,
)
from app.db.session import get_db

router = APIRouter(prefix="/workspaces", tags=["Workspaces"])


class WorkspaceCreate(BaseModel):
    name: str = Field(min_length=2, max_length=160)
    description: str = Field(default="", max_length=1000)


@router.get("")
def list_workspaces(current_user: User = Depends(get_current_user), db: Session = Depends(get_db)) -> List[Dict[str, Any]]:
    from app.api.v1.auth import _serialize_user_context

    return _serialize_user_context(db, current_user)["workspaces"]


@router.post("", status_code=status.HTTP_201_CREATED)
def create_workspace(
    payload: WorkspaceCreate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Dict[str, Any]:
    ws = Workspace(
        name=payload.name.strip(),
        kind="personal",
        description=payload.description.strip(),
        owner_user_id=current_user.id,
        organization_id=None,
        is_default=False,
    )
    db.add(ws)
    db.commit()
    return {"id": ws.id, "name": ws.name, "kind": ws.kind, "description": ws.description, "role": "owner"}


@router.get("/overview")
def workspace_overview(
    workspace: Workspace = Depends(get_active_workspace),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Dict[str, Any]:
    """Return real data powering the asymmetric Personal Workspace desk."""
    ws_id = workspace.id
    require_workspace_access(db, current_user, ws_id, min_role="viewer")

    projects = (
        db.query(ResearchProject)
        .filter(ResearchProject.workspace_id == ws_id, ResearchProject.status != "archived")
        .order_by(desc(ResearchProject.updated_at))
        .limit(6)
        .all()
    )
    sessions = (
        db.query(BrowserSession)
        .filter(BrowserSession.workspace_id == ws_id, BrowserSession.is_archived.is_(False))
        .order_by(desc(BrowserSession.updated_at))
        .limit(5)
        .all()
    )
    recent_resources = (
        db.query(KnowledgeResource)
        .filter(KnowledgeResource.workspace_id == ws_id, KnowledgeResource.is_archived.is_(False))
        .order_by(desc(KnowledgeResource.created_at))
        .limit(8)
        .all()
    )
    pinned_collections = (
        db.query(Collection)
        .filter(Collection.workspace_id == ws_id, Collection.is_pinned.is_(True))
        .order_by(Collection.sort_order)
        .limit(8)
        .all()
    )
    if not pinned_collections:
        pinned_collections = (
            db.query(Collection)
            .filter(Collection.workspace_id == ws_id)
            .order_by(Collection.sort_order)
            .limit(6)
            .all()
        )
    coll_counts = {}
    for c in pinned_collections:
        coll_counts[c.id] = db.query(CollectionItem).filter(CollectionItem.collection_id == c.id).count()

    active_rules = (
        db.query(AutomationRule)
        .filter(AutomationRule.workspace_id == ws_id)
        .order_by(desc(AutomationRule.is_active), desc(AutomationRule.execution_count))
        .limit(5)
        .all()
    )
    activity = (
        db.query(AuditEvent)
        .filter(AuditEvent.workspace_id == ws_id)
        .order_by(desc(AuditEvent.created_at))
        .limit(10)
        .all()
    )

    open_tab_count = db.query(BrowserTab).filter(BrowserTab.workspace_id == ws_id, BrowserTab.status == "open").count()
    unread_count = (
        db.query(KnowledgeResource)
        .filter(KnowledgeResource.workspace_id == ws_id, KnowledgeResource.is_archived.is_(False), KnowledgeResource.reading_status == "unread")
        .count()
    )
    resource_count = (
        db.query(KnowledgeResource)
        .filter(KnowledgeResource.workspace_id == ws_id, KnowledgeResource.is_archived.is_(False))
        .count()
    )

    return {
        "workspace": {
            "id": workspace.id,
            "name": workspace.name,
            "kind": workspace.kind,
            "organization_id": workspace.organization_id,
        },
        "counts": {
            "open_tabs": open_tab_count,
            "resources": resource_count,
            "unread": unread_count,
            "sessions": db.query(BrowserSession).filter(BrowserSession.workspace_id == ws_id, BrowserSession.is_archived.is_(False)).count(),
            "projects": db.query(ResearchProject).filter(ResearchProject.workspace_id == ws_id).count(),
        },
        "active_projects": [
            {
                "id": p.id,
                "name": p.name,
                "description": p.description,
                "status": p.status,
                "updated_at": p.updated_at.isoformat(),
            }
            for p in projects
        ],
        "recent_sessions": [
            {
                "id": s.id,
                "name": s.name,
                "category": s.category,
                "window_count": s.window_count,
                "tab_count": s.tab_count,
                "restore_count": s.restore_count,
                "updated_at": s.updated_at.isoformat(),
            }
            for s in sessions
        ],
        "recent_resources": [
            {
                "id": r.id,
                "title": r.title,
                "url": r.url,
                "domain": r.domain,
                "resource_type": r.resource_type,
                "reading_status": r.reading_status,
                "created_at": r.created_at.isoformat(),
            }
            for r in recent_resources
        ],
        "pinned_collections": [
            {
                "id": c.id,
                "name": c.name,
                "color": c.color,
                "is_pinned": c.is_pinned,
                "is_shared": c.is_shared,
                "item_count": coll_counts.get(c.id, 0),
            }
            for c in pinned_collections
        ],
        "automation_rules": [
            {
                "id": r.id,
                "name": r.name,
                "is_active": r.is_active,
                "execution_count": r.execution_count,
                "trigger_event": r.trigger_event,
            }
            for r in active_rules
        ],
        "recent_activity": [
            {
                "id": a.id,
                "action": a.action,
                "target_type": a.target_type,
                "detail": a.detail_json,
                "created_at": a.created_at.isoformat(),
            }
            for a in activity
        ],
    }
