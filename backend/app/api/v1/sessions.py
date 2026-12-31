from __future__ import annotations

from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel, Field
from sqlalchemy import desc
from sqlalchemy.orm import Session

from app.core.deps import get_active_workspace, get_current_user, require_workspace_access
from app.core.security import utcnow
from app.core.url_utils import normalize_url
from app.db.models import BrowserSession, BrowserTab, BrowserWindow, SessionRestoration, User, Workspace
from app.db.session import get_db
from app.services.audit_service import log_analytics, log_audit

router = APIRouter(prefix="/sessions", tags=["Session Restoration"])


class SessionCreatePayload(BaseModel):
    name: str = Field(min_length=1, max_length=200)
    description: str = ""
    category: str = "General"
    tags: List[str] = Field(default_factory=list)
    from_open_tabs: bool = True
    window_id: Optional[str] = None
    windows_manifest: Optional[List[Dict[str, Any]]] = None


class SessionUpdatePayload(BaseModel):
    name: Optional[str] = None
    description: Optional[str] = None
    category: Optional[str] = None
    tags: Optional[List[str]] = None
    is_archived: Optional[bool] = None


class SessionRestorePayload(BaseModel):
    mode: str = "new_window"  # new_window | current_window | selected_only
    selected_urls: Optional[List[str]] = None
    skip_duplicates: bool = True


def _serialize_session(s: BrowserSession, include_manifest: bool = True) -> Dict[str, Any]:
    data: Dict[str, Any] = {
        "id": s.id,
        "name": s.name,
        "description": s.description,
        "category": s.category,
        "tags": s.tags_json or [],
        "window_count": s.window_count,
        "tab_count": s.tab_count,
        "is_archived": s.is_archived,
        "restore_count": s.restore_count,
        "last_restored_at": s.last_restored_at.isoformat() if s.last_restored_at else None,
        "created_at": s.created_at.isoformat(),
        "updated_at": s.updated_at.isoformat(),
    }
    if include_manifest:
        data["windows_manifest"] = s.windows_manifest_json or []
    return data


@router.get("")
def list_sessions(
    category: str = Query(default=""),
    search: str = Query(default=""),
    include_archived: bool = Query(default=False),
    workspace: Workspace = Depends(get_active_workspace),
    db: Session = Depends(get_db),
) -> List[Dict[str, Any]]:
    q = db.query(BrowserSession).filter(BrowserSession.workspace_id == workspace.id)
    if not include_archived:
        q = q.filter(BrowserSession.is_archived.is_(False))
    if category.strip():
        q = q.filter(BrowserSession.category == category.strip())
    items = q.order_by(desc(BrowserSession.updated_at)).all()
    if search.strip():
        needle = search.strip().lower()
        items = [s for s in items if needle in s.name.lower() or needle in s.description.lower() or any(needle in t.lower() for t in (s.tags_json or []))]
    return [_serialize_session(s, include_manifest=True) for s in items]


@router.post("", status_code=status.HTTP_201_CREATED)
def create_session(
    payload: SessionCreatePayload,
    workspace: Workspace = Depends(get_active_workspace),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Dict[str, Any]:
    require_workspace_access(db, current_user, workspace.id, min_role="member")
    manifest: List[Dict[str, Any]] = []

    if payload.windows_manifest is not None:
        manifest = payload.windows_manifest
    elif payload.from_open_tabs:
        win_q = db.query(BrowserWindow).filter(BrowserWindow.workspace_id == workspace.id)
        if payload.window_id:
            win_q = win_q.filter(BrowserWindow.id == payload.window_id)
        wins = win_q.all()
        for w in wins:
            tabs = db.query(BrowserTab).filter(BrowserTab.window_id == w.id, BrowserTab.status != "closed").order_by(BrowserTab.tab_index).all()
            if not tabs:
                continue
            manifest.append(
                {
                    "label": w.label,
                    "tabs": [
                        {
                            "title": t.title,
                            "url": t.url,
                            "normalized_url": t.normalized_url,
                            "domain": t.domain,
                            "is_pinned": t.is_pinned,
                            "group_name": t.group_name,
                        }
                        for t in tabs
                    ],
                }
            )

    tab_count = sum(len(w.get("tabs", [])) for w in manifest)
    session = BrowserSession(
        workspace_id=workspace.id,
        owner_user_id=current_user.id,
        name=payload.name.strip(),
        description=payload.description.strip(),
        category=payload.category.strip() or "General",
        tags_json=[t.strip().lower() for t in payload.tags if t.strip()],
        windows_manifest_json=manifest,
        window_count=len(manifest),
        tab_count=tab_count,
    )
    db.add(session)
    db.flush()
    log_analytics(db, workspace_id=workspace.id, event_type="session_saved", meta={"tabs": tab_count})
    log_audit(db, action="session.saved", actor_user_id=current_user.id, workspace_id=workspace.id, target_type="session", target_id=session.id, detail={"name": session.name, "tabs": tab_count})
    db.commit()
    return _serialize_session(session)


@router.get("/compare")
def compare_sessions(
    left_id: str = Query(...),
    right_id: str = Query(...),
    workspace: Workspace = Depends(get_active_workspace),
    db: Session = Depends(get_db),
) -> Dict[str, Any]:
    left = db.query(BrowserSession).filter(BrowserSession.id == left_id, BrowserSession.workspace_id == workspace.id).first()
    right = db.query(BrowserSession).filter(BrowserSession.id == right_id, BrowserSession.workspace_id == workspace.id).first()
    if not left or not right:
        raise HTTPException(status_code=404, detail="One or both sessions not found.")

    def _flatten(s: BrowserSession) -> Dict[str, Dict[str, Any]]:
        out: Dict[str, Dict[str, Any]] = {}
        for w in s.windows_manifest_json or []:
            for t in w.get("tabs", []):
                norm = normalize_url(t.get("url", ""))
                out[norm.fingerprint] = {
                    "title": t.get("title") or norm.domain,
                    "url": t.get("url", ""),
                    "normalized_url": norm.normalized_url,
                    "domain": norm.domain,
                }
        return out

    lm = _flatten(left)
    rm = _flatten(right)
    lk = set(lm.keys())
    rk = set(rm.keys())

    return {
        "left": {"id": left.id, "name": left.name, "tab_count": len(lm)},
        "right": {"id": right.id, "name": right.name, "tab_count": len(rm)},
        "added_in_right": [rm[k] for k in sorted(rk - lk)],
        "removed_from_left": [lm[k] for k in sorted(lk - rk)],
        "unchanged": [rm[k] for k in sorted(lk & rk)],
    }


@router.get("/{session_id}")
def get_session(
    session_id: str,
    workspace: Workspace = Depends(get_active_workspace),
    db: Session = Depends(get_db),
) -> Dict[str, Any]:
    s = db.query(BrowserSession).filter(BrowserSession.id == session_id, BrowserSession.workspace_id == workspace.id).first()
    if not s:
        raise HTTPException(status_code=404, detail="Session not found.")
    history = (
        db.query(SessionRestoration)
        .filter(SessionRestoration.session_id == s.id)
        .order_by(desc(SessionRestoration.restored_at))
        .limit(20)
        .all()
    )
    data = _serialize_session(s)
    data["restoration_history"] = [
        {
            "id": h.id,
            "restored_count": h.restored_count,
            "skipped_duplicates": h.skipped_duplicates,
            "failed_urls": h.failed_urls_json or [],
            "mode": h.mode,
            "restored_at": h.restored_at.isoformat(),
        }
        for h in history
    ]
    return data


@router.patch("/{session_id}")
def update_session(
    session_id: str,
    payload: SessionUpdatePayload,
    workspace: Workspace = Depends(get_active_workspace),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Dict[str, Any]:
    require_workspace_access(db, current_user, workspace.id, min_role="member")
    s = db.query(BrowserSession).filter(BrowserSession.id == session_id, BrowserSession.workspace_id == workspace.id).first()
    if not s:
        raise HTTPException(status_code=404, detail="Session not found.")
    if payload.name is not None:
        s.name = payload.name.strip()
    if payload.description is not None:
        s.description = payload.description.strip()
    if payload.category is not None:
        s.category = payload.category.strip()
    if payload.tags is not None:
        s.tags_json = [t.strip().lower() for t in payload.tags if t.strip()]
    if payload.is_archived is not None:
        s.is_archived = payload.is_archived
    db.commit()
    return _serialize_session(s)


@router.post("/{session_id}/restore")
def restore_session(
    session_id: str,
    payload: SessionRestorePayload,
    workspace: Workspace = Depends(get_active_workspace),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Dict[str, Any]:
    """Validate and record a session restoration, preventing duplicate URLs and flagging unsafe URLs."""
    require_workspace_access(db, current_user, workspace.id, min_role="member")
    s = db.query(BrowserSession).filter(BrowserSession.id == session_id, BrowserSession.workspace_id == workspace.id).first()
    if not s:
        raise HTTPException(status_code=404, detail="Session not found.")

    selected_set = set(payload.selected_urls) if payload.selected_urls is not None else None
    seen_fp = set()
    if payload.skip_duplicates:
        existing_open = db.query(BrowserTab.url_fingerprint).filter(BrowserTab.workspace_id == workspace.id, BrowserTab.status == "open").all()
        seen_fp = {row[0] for row in existing_open}

    restorable_windows: List[Dict[str, Any]] = []
    skipped = 0
    failed: List[Dict[str, str]] = []
    restored = 0

    for w in s.windows_manifest_json or []:
        new_tabs = []
        for t in w.get("tabs", []):
            raw_url = str(t.get("url", "")).strip()
            if selected_set is not None and raw_url not in selected_set:
                continue
            norm = normalize_url(raw_url)
            if not norm.is_valid_http:
                failed.append({"url": raw_url, "reason": "Unsupported or non-HTTP URL scheme"})
                continue
            if payload.skip_duplicates and norm.fingerprint in seen_fp:
                skipped += 1
                continue
            seen_fp.add(norm.fingerprint)
            new_tabs.append({"title": t.get("title") or norm.domain, "url": raw_url, "is_pinned": bool(t.get("is_pinned", False))})
            restored += 1
        if new_tabs:
            restorable_windows.append({"label": w.get("label", "Restored Window"), "tabs": new_tabs})

    # Also recreate managed windows inside Browser Intelligence workbench
    for rw in restorable_windows:
        win = BrowserWindow(workspace_id=workspace.id, label=f"{s.name} — {rw['label']}")
        db.add(win)
        db.flush()
        for idx, t in enumerate(rw["tabs"]):
            norm = normalize_url(t["url"])
            db.add(
                BrowserTab(
                    workspace_id=workspace.id,
                    window_id=win.id,
                    title=t["title"][:500],
                    url=t["url"],
                    normalized_url=norm.normalized_url,
                    url_fingerprint=norm.fingerprint,
                    domain=norm.domain,
                    is_pinned=t["is_pinned"],
                    tab_index=idx,
                    stripped_params_json=norm.stripped_params,
                )
            )

    s.restore_count += 1
    s.last_restored_at = utcnow()
    rec = SessionRestoration(
        session_id=s.id,
        user_id=current_user.id,
        restored_count=restored,
        skipped_duplicates=skipped,
        failed_urls_json=failed,
        mode=payload.mode,
    )
    db.add(rec)
    log_analytics(db, workspace_id=workspace.id, event_type="session_restored", meta={"restored": restored, "skipped": skipped})
    log_audit(db, action="session.restored", actor_user_id=current_user.id, workspace_id=workspace.id, target_type="session", target_id=s.id, detail={"restored": restored, "skipped": skipped})
    db.commit()

    return {
        "session_id": s.id,
        "restored_count": restored,
        "skipped_duplicates": skipped,
        "failed_urls": failed,
        "windows_to_open": restorable_windows,
    }


@router.delete("/{session_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_session(
    session_id: str,
    workspace: Workspace = Depends(get_active_workspace),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> None:
    require_workspace_access(db, current_user, workspace.id, min_role="member")
    s = db.query(BrowserSession).filter(BrowserSession.id == session_id, BrowserSession.workspace_id == workspace.id).first()
    if not s:
        raise HTTPException(status_code=404, detail="Session not found.")
    db.delete(s)
    db.commit()
