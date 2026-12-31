from __future__ import annotations

from collections import defaultdict
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.core.deps import get_active_workspace, get_current_user, require_workspace_access
from app.core.security import utcnow
from app.core.url_utils import classify_domain_deterministic, normalize_url
from app.db.models import (
    BrowserDevice,
    BrowserTab,
    BrowserWindow,
    Collection,
    CollectionItem,
    KnowledgeResource,
    User,
    Workspace,
)
from app.db.session import get_db
from app.services.audit_service import log_analytics, log_audit
from app.services.automation_engine import dispatch_automation_event

router = APIRouter(prefix="/browser", tags=["Browser Intelligence"])


class TabInput(BaseModel):
    title: str = ""
    url: str
    favicon_url: str = ""
    group_name: str = ""
    group_color: str = "slate"
    is_pinned: bool = False
    chrome_tab_id: Optional[int] = None
    tab_index: int = 0


class WindowSyncInput(BaseModel):
    label: str = "Browser Window"
    chrome_window_id: Optional[int] = None
    is_focused: bool = False
    tabs: List[TabInput] = Field(default_factory=list)


class BrowserSyncPayload(BaseModel):
    device_identifier: str = Field(default="web-manual", min_length=1, max_length=120)
    device_name: str = "Chrome Browser"
    extension_version: str = "1.0.0"
    replace_existing: bool = False
    auto_group_by_domain: bool = True
    windows: List[WindowSyncInput]


class TabUpdatePayload(BaseModel):
    title: Optional[str] = None
    group_name: Optional[str] = None
    group_color: Optional[str] = None
    is_pinned: Optional[bool] = None
    window_id: Optional[str] = None
    status: Optional[str] = None


class BulkTabActionPayload(BaseModel):
    tab_ids: List[str] = Field(min_length=1)
    action: str  # close | pin | unpin | group | move_window | save_to_vault
    group_name: Optional[str] = None
    target_window_id: Optional[str] = None
    collection_id: Optional[str] = None


class GroupRenamePayload(BaseModel):
    old_name: str
    new_name: str


class CreateTabPayload(BaseModel):
    window_id: Optional[str] = None
    window_label: str = "Imported Tabs"
    title: str = ""
    url: str
    group_name: str = ""
    is_pinned: bool = False


class BulkImportUrlsPayload(BaseModel):
    window_label: str = "Imported Batch"
    raw_text: str = Field(min_length=1)
    auto_group: bool = True


def _serialize_tab(t: BrowserTab, duplicate_counts: Dict[str, int]) -> Dict[str, Any]:
    return {
        "id": t.id,
        "window_id": t.window_id,
        "chrome_tab_id": t.chrome_tab_id,
        "title": t.title or t.domain,
        "url": t.url,
        "normalized_url": t.normalized_url,
        "url_fingerprint": t.url_fingerprint,
        "domain": t.domain,
        "favicon_url": t.favicon_url,
        "group_name": t.group_name,
        "group_color": t.group_color,
        "is_pinned": t.is_pinned,
        "tab_index": t.tab_index,
        "status": t.status,
        "stripped_params": t.stripped_params_json or [],
        "is_duplicate": duplicate_counts.get(t.url_fingerprint, 0) > 1,
        "duplicate_count": duplicate_counts.get(t.url_fingerprint, 1),
        "created_at": t.created_at.isoformat(),
    }


@router.get("/state")
def get_browser_state(
    search: str = Query(default=""),
    domain: str = Query(default=""),
    group: str = Query(default=""),
    window_id: str = Query(default=""),
    duplicates_only: bool = Query(default=False),
    pinned_only: bool = Query(default=False),
    sort: str = Query(default="index"),  # index | title | domain | recent
    include_closed: bool = Query(default=False),
    workspace: Workspace = Depends(get_active_workspace),
    db: Session = Depends(get_db),
) -> Dict[str, Any]:
    ws_id = workspace.id
    devices = db.query(BrowserDevice).filter(BrowserDevice.workspace_id == ws_id).all()
    windows = db.query(BrowserWindow).filter(BrowserWindow.workspace_id == ws_id).order_by(BrowserWindow.updated_at.desc()).all()

    tab_query = db.query(BrowserTab).filter(BrowserTab.workspace_id == ws_id)
    if not include_closed:
        tab_query = tab_query.filter(BrowserTab.status != "closed")
    all_open_tabs = tab_query.all()

    # Deterministic duplicate map across open tabs in this workspace
    fp_counts: Dict[str, int] = defaultdict(int)
    group_counts: Dict[str, int] = defaultdict(int)
    domain_counts: Dict[str, int] = defaultdict(int)
    for t in all_open_tabs:
        fp_counts[t.url_fingerprint] += 1
        gname = t.group_name or "Ungrouped"
        group_counts[gname] += 1
        domain_counts[t.domain] += 1

    filtered = list(all_open_tabs)
    if search.strip():
        q = search.strip().lower()
        filtered = [t for t in filtered if q in t.title.lower() or q in t.url.lower() or q in t.domain.lower() or q in t.group_name.lower()]
    if domain.strip():
        filtered = [t for t in filtered if t.domain.lower() == domain.strip().lower()]
    if group.strip():
        if group == "Ungrouped":
            filtered = [t for t in filtered if not t.group_name]
        else:
            filtered = [t for t in filtered if t.group_name == group]
    if window_id.strip():
        filtered = [t for t in filtered if t.window_id == window_id]
    if duplicates_only:
        filtered = [t for t in filtered if fp_counts[t.url_fingerprint] > 1]
    if pinned_only:
        filtered = [t for t in filtered if t.is_pinned]

    if sort == "title":
        filtered.sort(key=lambda t: t.title.lower())
    elif sort == "domain":
        filtered.sort(key=lambda t: (t.domain.lower(), t.title.lower()))
    elif sort == "recent":
        filtered.sort(key=lambda t: t.created_at, reverse=True)
    else:
        filtered.sort(key=lambda t: (t.window_id, not t.is_pinned, t.tab_index))

    duplicate_groups = []
    seen_fp = defaultdict(list)
    for t in all_open_tabs:
        if fp_counts[t.url_fingerprint] > 1:
            seen_fp[t.url_fingerprint].append(t)
    for fp, items in seen_fp.items():
        duplicate_groups.append(
            {
                "fingerprint": fp,
                "normalized_url": items[0].normalized_url,
                "count": len(items),
                "tab_ids": [i.id for i in items],
            }
        )

    return {
        "devices": [
            {
                "id": d.id,
                "name": d.name,
                "browser_name": d.browser_name,
                "extension_version": d.extension_version,
                "last_synced_at": d.last_synced_at.isoformat(),
            }
            for d in devices
        ],
        "windows": [
            {
                "id": w.id,
                "label": w.label,
                "is_focused": w.is_focused,
                "tab_count": sum(1 for t in all_open_tabs if t.window_id == w.id),
            }
            for w in windows
        ],
        "groups": [{"name": k, "count": v} for k, v in sorted(group_counts.items(), key=lambda x: (-x[1], x[0]))],
        "domains": [{"domain": k, "count": v} for k, v in sorted(domain_counts.items(), key=lambda x: (-x[1], x[0]))[:20]],
        "tabs": [_serialize_tab(t, fp_counts) for t in filtered],
        "duplicate_groups": duplicate_groups,
        "summary": {
            "total_open": len(all_open_tabs),
            "filtered_count": len(filtered),
            "duplicate_tabs": sum(c - 1 for c in fp_counts.values() if c > 1),
            "pinned_count": sum(1 for t in all_open_tabs if t.is_pinned),
            "tracking_params_stripped": sum(1 for t in all_open_tabs if t.stripped_params_json),
        },
    }


@router.post("/sync", status_code=status.HTTP_200_OK)
def sync_browser_tabs(
    payload: BrowserSyncPayload,
    workspace: Workspace = Depends(get_active_workspace),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Dict[str, Any]:
    require_workspace_access(db, current_user, workspace.id, min_role="member")

    device = (
        db.query(BrowserDevice)
        .filter(BrowserDevice.workspace_id == workspace.id, BrowserDevice.device_identifier == payload.device_identifier)
        .first()
    )
    if not device:
        device = BrowserDevice(
            workspace_id=workspace.id,
            user_id=current_user.id,
            device_identifier=payload.device_identifier,
            name=payload.device_name,
            extension_version=payload.extension_version,
        )
        db.add(device)
        db.flush()
    else:
        device.last_synced_at = utcnow()
        device.extension_version = payload.extension_version

    if payload.replace_existing:
        old_windows = db.query(BrowserWindow).filter(BrowserWindow.workspace_id == workspace.id, BrowserWindow.device_id == device.id).all()
        for ow in old_windows:
            db.delete(ow)
        db.flush()

    synced_windows = 0
    synced_tabs = 0
    for w_in in payload.windows:
        win = BrowserWindow(
            workspace_id=workspace.id,
            device_id=device.id,
            chrome_window_id=w_in.chrome_window_id,
            label=w_in.label or f"Window {synced_windows + 1}",
            is_focused=w_in.is_focused,
        )
        db.add(win)
        db.flush()
        synced_windows += 1

        for idx, t_in in enumerate(w_in.tabs):
            if not t_in.url.strip():
                continue
            norm = normalize_url(t_in.url)
            group_name = t_in.group_name.strip()
            if not group_name and payload.auto_group_by_domain:
                group_name = classify_domain_deterministic(norm.domain, t_in.url)
            db.add(
                BrowserTab(
                    workspace_id=workspace.id,
                    window_id=win.id,
                    chrome_tab_id=t_in.chrome_tab_id,
                    title=(t_in.title or norm.domain)[:500],
                    url=t_in.url.strip(),
                    normalized_url=norm.normalized_url,
                    url_fingerprint=norm.fingerprint,
                    domain=norm.domain,
                    favicon_url=t_in.favicon_url,
                    group_name=group_name,
                    group_color=t_in.group_color or "slate",
                    is_pinned=t_in.is_pinned,
                    tab_index=t_in.tab_index if t_in.tab_index is not None else idx,
                    stripped_params_json=norm.stripped_params,
                )
            )
            synced_tabs += 1

    log_analytics(db, workspace_id=workspace.id, event_type="browser_synced", meta={"tabs": synced_tabs, "windows": synced_windows})
    log_audit(db, action="browser.synced", actor_user_id=current_user.id, workspace_id=workspace.id, target_type="device", target_id=device.id, detail={"tabs": synced_tabs})
    db.commit()
    return {"status": "synced", "device_id": device.id, "windows_synced": synced_windows, "tabs_synced": synced_tabs}


@router.post("/tabs", status_code=status.HTTP_201_CREATED)
def add_tab(
    payload: CreateTabPayload,
    workspace: Workspace = Depends(get_active_workspace),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Dict[str, Any]:
    require_workspace_access(db, current_user, workspace.id, min_role="member")
    win = None
    if payload.window_id:
        win = db.query(BrowserWindow).filter(BrowserWindow.id == payload.window_id, BrowserWindow.workspace_id == workspace.id).first()
    if not win:
        win = BrowserWindow(workspace_id=workspace.id, label=payload.window_label or "Captured Window")
        db.add(win)
        db.flush()

    norm = normalize_url(payload.url)
    gname = payload.group_name.strip() or classify_domain_deterministic(norm.domain, payload.url)
    tab = BrowserTab(
        workspace_id=workspace.id,
        window_id=win.id,
        title=(payload.title.strip() or norm.domain)[:500],
        url=payload.url.strip(),
        normalized_url=norm.normalized_url,
        url_fingerprint=norm.fingerprint,
        domain=norm.domain,
        group_name=gname,
        is_pinned=payload.is_pinned,
        stripped_params_json=norm.stripped_params,
    )
    db.add(tab)
    db.commit()
    return _serialize_tab(tab, {tab.url_fingerprint: 1})


@router.post("/import-urls", status_code=status.HTTP_201_CREATED)
def import_urls_batch(
    payload: BulkImportUrlsPayload,
    workspace: Workspace = Depends(get_active_workspace),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Dict[str, Any]:
    """Import newline-separated URLs or `Title | URL` entries into a managed browser window."""
    require_workspace_access(db, current_user, workspace.id, min_role="member")
    lines = [ln.strip() for ln in payload.raw_text.splitlines() if ln.strip()]
    win = BrowserWindow(workspace_id=workspace.id, label=payload.window_label.strip() or "Imported Batch")
    db.add(win)
    db.flush()

    imported = 0
    for idx, line in enumerate(lines[:300]):
        if "|" in line:
            parts = line.split("|", 1)
            title, raw_url = parts[0].strip(), parts[1].strip()
        else:
            title, raw_url = "", line
        norm = normalize_url(raw_url)
        if not norm.normalized_url:
            continue
        db.add(
            BrowserTab(
                workspace_id=workspace.id,
                window_id=win.id,
                title=(title or norm.domain)[:500],
                url=raw_url,
                normalized_url=norm.normalized_url,
                url_fingerprint=norm.fingerprint,
                domain=norm.domain,
                group_name=classify_domain_deterministic(norm.domain, raw_url) if payload.auto_group else "",
                tab_index=idx,
                stripped_params_json=norm.stripped_params,
            )
        )
        imported += 1
    log_analytics(db, workspace_id=workspace.id, event_type="tabs_imported", meta={"count": imported})
    db.commit()
    return {"window_id": win.id, "imported_count": imported}


@router.patch("/tabs/{tab_id}")
def update_tab(
    tab_id: str,
    payload: TabUpdatePayload,
    workspace: Workspace = Depends(get_active_workspace),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Dict[str, Any]:
    require_workspace_access(db, current_user, workspace.id, min_role="member")
    tab = db.query(BrowserTab).filter(BrowserTab.id == tab_id, BrowserTab.workspace_id == workspace.id).first()
    if not tab:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Tab not found.")

    if payload.title is not None:
        tab.title = payload.title.strip()[:500]
    if payload.group_name is not None:
        tab.group_name = payload.group_name.strip()
    if payload.group_color is not None:
        tab.group_color = payload.group_color
    if payload.is_pinned is not None:
        tab.is_pinned = payload.is_pinned
    if payload.status is not None and payload.status in {"open", "saved", "closed"}:
        tab.status = payload.status
    if payload.window_id is not None:
        target = db.query(BrowserWindow).filter(BrowserWindow.id == payload.window_id, BrowserWindow.workspace_id == workspace.id).first()
        if not target:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Target window not found.")
        tab.window_id = target.id
    db.commit()
    return _serialize_tab(tab, {tab.url_fingerprint: 1})


@router.post("/auto-group")
def apply_auto_grouping(
    workspace: Workspace = Depends(get_active_workspace),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Dict[str, Any]:
    """Deterministically group all open tabs using documented domain classification rules."""
    require_workspace_access(db, current_user, workspace.id, min_role="member")
    tabs = db.query(BrowserTab).filter(BrowserTab.workspace_id == workspace.id, BrowserTab.status == "open").all()
    updated = 0
    for t in tabs:
        new_group = classify_domain_deterministic(t.domain, t.url)
        if t.group_name != new_group:
            t.group_name = new_group
            updated += 1
    db.commit()
    return {"updated_tabs": updated, "rule_source": "builtin_domain_categories"}


@router.post("/groups/rename")
def rename_group(
    payload: GroupRenamePayload,
    workspace: Workspace = Depends(get_active_workspace),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Dict[str, Any]:
    require_workspace_access(db, current_user, workspace.id, min_role="member")
    old_n = "" if payload.old_name == "Ungrouped" else payload.old_name.strip()
    new_n = payload.new_name.strip()
    tabs = db.query(BrowserTab).filter(BrowserTab.workspace_id == workspace.id, BrowserTab.group_name == old_n).all()
    for t in tabs:
        t.group_name = new_n
    db.commit()
    return {"updated": len(tabs), "group_name": new_n}


@router.post("/bulk-action")
def bulk_tab_action(
    payload: BulkTabActionPayload,
    workspace: Workspace = Depends(get_active_workspace),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Dict[str, Any]:
    require_workspace_access(db, current_user, workspace.id, min_role="member")
    tabs = db.query(BrowserTab).filter(BrowserTab.workspace_id == workspace.id, BrowserTab.id.in_(payload.tab_ids)).all()
    if not tabs:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="No matching tabs found.")

    action = payload.action
    affected = 0
    created_resource_ids: List[str] = []

    if action == "close":
        for t in tabs:
            t.status = "closed"
            affected += 1
    elif action == "pin":
        for t in tabs:
            t.is_pinned = True
            affected += 1
    elif action == "unpin":
        for t in tabs:
            t.is_pinned = False
            affected += 1
    elif action == "group":
        gname = (payload.group_name or "").strip()
        for t in tabs:
            t.group_name = gname
            affected += 1
    elif action == "move_window":
        if not payload.target_window_id:
            raise HTTPException(status_code=400, detail="target_window_id required.")
        target = db.query(BrowserWindow).filter(BrowserWindow.id == payload.target_window_id, BrowserWindow.workspace_id == workspace.id).first()
        if not target:
            raise HTTPException(status_code=404, detail="Target window not found.")
        for t in tabs:
            t.window_id = target.id
            affected += 1
    elif action == "save_to_vault":
        coll = None
        if payload.collection_id:
            coll = db.query(Collection).filter(Collection.id == payload.collection_id, Collection.workspace_id == workspace.id).first()
        for t in tabs:
            existing = (
                db.query(KnowledgeResource)
                .filter(KnowledgeResource.workspace_id == workspace.id, KnowledgeResource.url_fingerprint == t.url_fingerprint)
                .first()
            )
            res = existing
            if not res:
                res = KnowledgeResource(
                    workspace_id=workspace.id,
                    owner_user_id=current_user.id,
                    resource_type="webpage",
                    title=t.title or t.domain,
                    url=t.url,
                    normalized_url=t.normalized_url,
                    url_fingerprint=t.url_fingerprint,
                    domain=t.domain,
                    favicon_url=t.favicon_url,
                )
                db.add(res)
                db.flush()
                log_analytics(db, workspace_id=workspace.id, event_type="resource_captured", domain=res.domain)
                dispatch_automation_event(db, workspace_id=workspace.id, event_type="resource.created", resource=res)
                created_resource_ids.append(res.id)
            if coll:
                exists_link = db.query(CollectionItem).filter(CollectionItem.collection_id == coll.id, CollectionItem.resource_id == res.id).first()
                if not exists_link:
                    db.add(CollectionItem(collection_id=coll.id, resource_id=res.id))
            t.status = "saved"
            affected += 1
    else:
        raise HTTPException(status_code=400, detail=f"Unsupported bulk action '{action}'.")

    log_audit(db, action=f"browser.bulk_{action}", actor_user_id=current_user.id, workspace_id=workspace.id, detail={"count": affected})
    db.commit()
    return {"action": action, "affected": affected, "created_resource_ids": created_resource_ids}
