from __future__ import annotations

import json
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, Response, status
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session, joinedload

from app.core.deps import get_active_workspace, get_current_user, require_workspace_access
from app.db.models import Collection, CollectionItem, KnowledgeResource, ResourceTag, User, Workspace
from app.db.session import get_db
from app.services.audit_service import log_audit

router = APIRouter(prefix="/collections", tags=["Collections"])


class CollectionCreatePayload(BaseModel):
    name: str = Field(min_length=1, max_length=160)
    description: str = ""
    parent_id: Optional[str] = None
    color: str = "cobalt"
    is_pinned: bool = False
    is_shared: bool = False
    share_permission: str = "view"


class CollectionUpdatePayload(BaseModel):
    name: Optional[str] = None
    description: Optional[str] = None
    parent_id: Optional[str] = None
    color: Optional[str] = None
    sort_order: Optional[int] = None
    is_pinned: Optional[bool] = None
    is_shared: Optional[bool] = None
    share_permission: Optional[str] = None


class CollectionItemTransferPayload(BaseModel):
    resource_id: str
    target_collection_id: str
    mode: str = "move"  # move | copy


class CollectionMergePayload(BaseModel):
    source_collection_id: str
    target_collection_id: str
    delete_source: bool = True


class ReorderItemsPayload(BaseModel):
    resource_ids: List[str]


@router.get("")
def list_collections(
    workspace: Workspace = Depends(get_active_workspace),
    db: Session = Depends(get_db),
) -> List[Dict[str, Any]]:
    colls = (
        db.query(Collection)
        .filter(Collection.workspace_id == workspace.id)
        .order_by(Collection.sort_order, Collection.name)
        .all()
    )
    items = db.query(CollectionItem).filter(CollectionItem.collection_id.in_([c.id for c in colls])).all() if colls else []
    counts: Dict[str, int] = {}
    for it in items:
        counts[it.collection_id] = counts.get(it.collection_id, 0) + 1

    return [
        {
            "id": c.id,
            "name": c.name,
            "description": c.description,
            "parent_id": c.parent_id,
            "color": c.color,
            "sort_order": c.sort_order,
            "is_pinned": c.is_pinned,
            "is_shared": c.is_shared,
            "share_permission": c.share_permission,
            "item_count": counts.get(c.id, 0),
            "created_at": c.created_at.isoformat(),
        }
        for c in colls
    ]


@router.post("", status_code=status.HTTP_201_CREATED)
def create_collection(
    payload: CollectionCreatePayload,
    workspace: Workspace = Depends(get_active_workspace),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Dict[str, Any]:
    require_workspace_access(db, current_user, workspace.id, min_role="member")
    if payload.parent_id:
        parent = db.query(Collection).filter(Collection.id == payload.parent_id, Collection.workspace_id == workspace.id).first()
        if not parent:
            raise HTTPException(status_code=404, detail="Parent collection not found.")

    c = Collection(
        workspace_id=workspace.id,
        owner_user_id=current_user.id,
        parent_id=payload.parent_id,
        name=payload.name.strip(),
        description=payload.description.strip(),
        color=payload.color,
        is_pinned=payload.is_pinned,
        is_shared=payload.is_shared,
        share_permission=payload.share_permission if payload.share_permission in {"view", "comment", "edit"} else "view",
    )
    db.add(c)
    db.commit()
    return {
        "id": c.id,
        "name": c.name,
        "description": c.description,
        "parent_id": c.parent_id,
        "color": c.color,
        "sort_order": c.sort_order,
        "is_pinned": c.is_pinned,
        "is_shared": c.is_shared,
        "share_permission": c.share_permission,
        "item_count": 0,
        "created_at": c.created_at.isoformat(),
    }


@router.get("/{collection_id}/items")
def list_collection_items(
    collection_id: str,
    workspace: Workspace = Depends(get_active_workspace),
    db: Session = Depends(get_db),
) -> List[Dict[str, Any]]:
    coll = db.query(Collection).filter(Collection.id == collection_id, Collection.workspace_id == workspace.id).first()
    if not coll:
        raise HTTPException(status_code=404, detail="Collection not found.")
    links = (
        db.query(CollectionItem)
        .filter(CollectionItem.collection_id == coll.id)
        .order_by(CollectionItem.sort_order, CollectionItem.added_at)
        .all()
    )
    res_ids = [l.resource_id for l in links]
    if not res_ids:
        return []
    resources = (
        db.query(KnowledgeResource)
        .options(joinedload(KnowledgeResource.tag_links).joinedload(ResourceTag.tag))
        .filter(KnowledgeResource.id.in_(res_ids))
        .all()
    )
    rmap = {r.id: r for r in resources}
    out = []
    for l in links:
        r = rmap.get(l.resource_id)
        if not r:
            continue
        out.append(
            {
                "id": r.id,
                "title": r.title,
                "url": r.url,
                "domain": r.domain,
                "resource_type": r.resource_type,
                "reading_status": r.reading_status,
                "tags": sorted([tl.tag.name for tl in r.tag_links if tl.tag]),
                "sort_order": l.sort_order,
            }
        )
    return out


@router.post("/{collection_id}/items/{resource_id}", status_code=status.HTTP_201_CREATED)
def add_item_to_collection(
    collection_id: str,
    resource_id: str,
    workspace: Workspace = Depends(get_active_workspace),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Dict[str, Any]:
    require_workspace_access(db, current_user, workspace.id, min_role="member")
    coll = db.query(Collection).filter(Collection.id == collection_id, Collection.workspace_id == workspace.id).first()
    res = db.query(KnowledgeResource).filter(KnowledgeResource.id == resource_id, KnowledgeResource.workspace_id == workspace.id).first()
    if not coll or not res:
        raise HTTPException(status_code=404, detail="Collection or resource not found.")
    existing = db.query(CollectionItem).filter(CollectionItem.collection_id == coll.id, CollectionItem.resource_id == res.id).first()
    if not existing:
        db.add(CollectionItem(collection_id=coll.id, resource_id=res.id))
        db.commit()
    return {"collection_id": coll.id, "resource_id": res.id, "status": "added"}


@router.delete("/{collection_id}/items/{resource_id}", status_code=status.HTTP_204_NO_CONTENT)
def remove_item_from_collection(
    collection_id: str,
    resource_id: str,
    workspace: Workspace = Depends(get_active_workspace),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> None:
    require_workspace_access(db, current_user, workspace.id, min_role="member")
    link = db.query(CollectionItem).filter(CollectionItem.collection_id == collection_id, CollectionItem.resource_id == resource_id).first()
    if link:
        db.delete(link)
        db.commit()


@router.post("/{collection_id}/transfer")
def transfer_item(
    collection_id: str,
    payload: CollectionItemTransferPayload,
    workspace: Workspace = Depends(get_active_workspace),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Dict[str, Any]:
    """Move or copy a resource between collections (powers drag-and-drop and keyboard Move)."""
    require_workspace_access(db, current_user, workspace.id, min_role="member")
    src = db.query(Collection).filter(Collection.id == collection_id, Collection.workspace_id == workspace.id).first()
    dst = db.query(Collection).filter(Collection.id == payload.target_collection_id, Collection.workspace_id == workspace.id).first()
    if not src or not dst:
        raise HTTPException(status_code=404, detail="Source or target collection not found.")

    existing_dst = db.query(CollectionItem).filter(CollectionItem.collection_id == dst.id, CollectionItem.resource_id == payload.resource_id).first()
    if not existing_dst:
        db.add(CollectionItem(collection_id=dst.id, resource_id=payload.resource_id))
    if payload.mode == "move" and src.id != dst.id:
        src_link = db.query(CollectionItem).filter(CollectionItem.collection_id == src.id, CollectionItem.resource_id == payload.resource_id).first()
        if src_link:
            db.delete(src_link)
    db.commit()
    return {"mode": payload.mode, "resource_id": payload.resource_id, "target_collection_id": dst.id}


@router.post("/{collection_id}/reorder")
def reorder_collection_items(
    collection_id: str,
    payload: ReorderItemsPayload,
    workspace: Workspace = Depends(get_active_workspace),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Dict[str, Any]:
    require_workspace_access(db, current_user, workspace.id, min_role="member")
    for idx, rid in enumerate(payload.resource_ids):
        link = db.query(CollectionItem).filter(CollectionItem.collection_id == collection_id, CollectionItem.resource_id == rid).first()
        if link:
            link.sort_order = idx
    db.commit()
    return {"reordered": len(payload.resource_ids)}


@router.post("/merge")
def merge_collections(
    payload: CollectionMergePayload,
    workspace: Workspace = Depends(get_active_workspace),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Dict[str, Any]:
    require_workspace_access(db, current_user, workspace.id, min_role="member")
    if payload.source_collection_id == payload.target_collection_id:
        raise HTTPException(status_code=400, detail="Cannot merge a collection into itself.")
    src = db.query(Collection).filter(Collection.id == payload.source_collection_id, Collection.workspace_id == workspace.id).first()
    dst = db.query(Collection).filter(Collection.id == payload.target_collection_id, Collection.workspace_id == workspace.id).first()
    if not src or not dst:
        raise HTTPException(status_code=404, detail="Collection not found.")

    src_links = db.query(CollectionItem).filter(CollectionItem.collection_id == src.id).all()
    moved = 0
    for sl in src_links:
        exists = db.query(CollectionItem).filter(CollectionItem.collection_id == dst.id, CollectionItem.resource_id == sl.resource_id).first()
        if not exists:
            db.add(CollectionItem(collection_id=dst.id, resource_id=sl.resource_id))
            moved += 1
    if payload.delete_source:
        db.delete(src)
    log_audit(db, action="collection.merged", actor_user_id=current_user.id, workspace_id=workspace.id, detail={"moved": moved, "target": dst.name})
    db.commit()
    return {"moved": moved, "target_collection_id": dst.id, "source_deleted": payload.delete_source}


@router.patch("/{collection_id}")
def update_collection(
    collection_id: str,
    payload: CollectionUpdatePayload,
    workspace: Workspace = Depends(get_active_workspace),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Dict[str, Any]:
    require_workspace_access(db, current_user, workspace.id, min_role="member")
    c = db.query(Collection).filter(Collection.id == collection_id, Collection.workspace_id == workspace.id).first()
    if not c:
        raise HTTPException(status_code=404, detail="Collection not found.")
    if payload.name is not None:
        c.name = payload.name.strip()
    if payload.description is not None:
        c.description = payload.description.strip()
    if payload.color is not None:
        c.color = payload.color
    if payload.sort_order is not None:
        c.sort_order = payload.sort_order
    if payload.is_pinned is not None:
        c.is_pinned = payload.is_pinned
    if payload.is_shared is not None:
        c.is_shared = payload.is_shared
    if payload.share_permission is not None and payload.share_permission in {"view", "comment", "edit"}:
        c.share_permission = payload.share_permission
    if payload.parent_id is not None:
        c.parent_id = None if payload.parent_id in ("", c.id) else payload.parent_id
    db.commit()
    return {"id": c.id, "name": c.name, "is_pinned": c.is_pinned, "is_shared": c.is_shared, "share_permission": c.share_permission}


@router.get("/{collection_id}/export")
def export_collection(
    collection_id: str,
    format: str = Query(default="json"),
    workspace: Workspace = Depends(get_active_workspace),
    db: Session = Depends(get_db),
) -> Response:
    coll = db.query(Collection).filter(Collection.id == collection_id, Collection.workspace_id == workspace.id).first()
    if not coll:
        raise HTTPException(status_code=404, detail="Collection not found.")
    items = list_collection_items(collection_id, workspace, db)
    if format == "html":
        lines = [
            "<!DOCTYPE NETSCAPE-Bookmark-file-1>",
            f"<TITLE>{coll.name}</TITLE><H1>{coll.name}</H1><DL><p>",
        ]
        for it in items:
            if it["url"]:
                lines.append(f'<DT><A HREF="{it["url"]}">{it["title"]}</A>')
        lines.append("</DL><p>")
        return Response(content="\n".join(lines), media_type="text/html", headers={"Content-Disposition": f'attachment; filename="{coll.name}.html"'})
    return Response(content=json.dumps({"collection": coll.name, "description": coll.description, "items": items}, indent=2), media_type="application/json")


@router.delete("/{collection_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_collection(
    collection_id: str,
    workspace: Workspace = Depends(get_active_workspace),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> None:
    require_workspace_access(db, current_user, workspace.id, min_role="member")
    c = db.query(Collection).filter(Collection.id == collection_id, Collection.workspace_id == workspace.id).first()
    if not c:
        raise HTTPException(status_code=404, detail="Collection not found.")
    db.delete(c)
    db.commit()
