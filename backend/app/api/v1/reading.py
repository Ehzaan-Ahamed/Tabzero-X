from __future__ import annotations

from typing import Any, Dict, List

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field
from sqlalchemy import desc
from sqlalchemy.orm import Session, joinedload

from app.core.deps import get_active_workspace, get_current_user, require_workspace_access
from app.core.security import utcnow
from app.db.models import Annotation, KnowledgeResource, ReadingRecord, ResourceTag, User, Workspace
from app.db.session import get_db
from app.services.audit_service import log_analytics

router = APIRouter(prefix="/reading", tags=["Reading Studio"])


class ReadingLogPayload(BaseModel):
    minutes_logged: int = Field(ge=0, le=600)
    progress_pct: int = Field(ge=0, le=100)
    status_after: str = "in_progress"
    note: str = ""


@router.get("/queue")
def get_reading_queue(
    status: str = Query(default=""),
    search: str = Query(default=""),
    workspace: Workspace = Depends(get_active_workspace),
    db: Session = Depends(get_db),
) -> Dict[str, Any]:
    q = (
        db.query(KnowledgeResource)
        .options(joinedload(KnowledgeResource.tag_links).joinedload(ResourceTag.tag))
        .filter(KnowledgeResource.workspace_id == workspace.id, KnowledgeResource.is_archived.is_(False))
    )
    items = q.order_by(desc(KnowledgeResource.is_pinned), desc(KnowledgeResource.updated_at)).all()

    counts = {
        "all": len(items),
        "unread": sum(1 for r in items if r.reading_status == "unread"),
        "in_progress": sum(1 for r in items if r.reading_status == "in_progress"),
        "completed": sum(1 for r in items if r.reading_status == "completed"),
    }
    if status in {"unread", "in_progress", "completed"}:
        items = [r for r in items if r.reading_status == status]
    if search.strip():
        needle = search.strip().lower()
        items = [r for r in items if needle in r.title.lower() or needle in r.domain.lower() or needle in r.content_text.lower()]

    history = (
        db.query(ReadingRecord)
        .filter(ReadingRecord.workspace_id == workspace.id)
        .order_by(desc(ReadingRecord.recorded_at))
        .limit(15)
        .all()
    )

    return {
        "counts": counts,
        "total_minutes_logged": sum(r.reading_time_minutes for r in items),
        "items": [
            {
                "id": r.id,
                "title": r.title,
                "url": r.url,
                "domain": r.domain,
                "resource_type": r.resource_type,
                "description": r.description,
                "content_text": r.content_text,
                "reading_status": r.reading_status,
                "reading_progress_pct": r.reading_progress_pct,
                "reading_time_minutes": r.reading_time_minutes,
                "tags": sorted([tl.tag.name for tl in r.tag_links if tl.tag]),
                "last_read_at": r.last_read_at.isoformat() if r.last_read_at else None,
            }
            for r in items
        ],
        "history": [
            {
                "id": h.id,
                "resource_id": h.resource_id,
                "minutes_logged": h.minutes_logged,
                "progress_pct": h.progress_pct,
                "status_after": h.status_after,
                "note": h.note,
                "recorded_at": h.recorded_at.isoformat(),
            }
            for h in history
        ],
    }


@router.post("/{resource_id}/log")
def log_reading_session(
    resource_id: str,
    payload: ReadingLogPayload,
    workspace: Workspace = Depends(get_active_workspace),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Dict[str, Any]:
    require_workspace_access(db, current_user, workspace.id, min_role="member")
    res = db.query(KnowledgeResource).filter(KnowledgeResource.id == resource_id, KnowledgeResource.workspace_id == workspace.id).first()
    if not res:
        raise HTTPException(status_code=404, detail="Resource not found.")

    final_status = payload.status_after if payload.status_after in {"unread", "in_progress", "completed"} else res.reading_status
    if payload.progress_pct >= 100:
        final_status = "completed"
    res.reading_status = final_status
    res.reading_progress_pct = 100 if final_status == "completed" else payload.progress_pct
    res.reading_time_minutes += payload.minutes_logged
    res.last_read_at = utcnow()

    rec = ReadingRecord(
        workspace_id=workspace.id,
        resource_id=res.id,
        user_id=current_user.id,
        minutes_logged=payload.minutes_logged,
        progress_pct=res.reading_progress_pct,
        status_after=final_status,
        note=payload.note.strip(),
    )
    db.add(rec)
    log_analytics(db, workspace_id=workspace.id, event_type="reading_logged", domain=res.domain, meta={"minutes": payload.minutes_logged, "status": final_status})
    db.commit()
    return {
        "resource_id": res.id,
        "reading_status": res.reading_status,
        "reading_progress_pct": res.reading_progress_pct,
        "reading_time_minutes": res.reading_time_minutes,
    }
