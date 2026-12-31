from __future__ import annotations

import csv
import io
import json
from collections import defaultdict
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, Response, status
from pydantic import BaseModel, Field
from sqlalchemy import desc
from sqlalchemy.orm import Session, joinedload

from app.core.deps import get_active_workspace, get_current_user, require_workspace_access
from app.core.security import utcnow
from app.core.url_utils import normalize_url
from app.db.models import (
    Annotation,
    Collection,
    CollectionItem,
    KnowledgeResource,
    ResourceNote,
    ResourceTag,
    ResourceVersion,
    Tag,
    User,
    Workspace,
)
from app.db.session import get_db
from app.services.audit_service import log_analytics, log_audit
from app.services.automation_engine import dispatch_automation_event
from app.services.search_service import parse_query, score_resource

router = APIRouter(prefix="/resources", tags=["Knowledge Vault"])


class ResourceCreatePayload(BaseModel):
    title: str = Field(min_length=1, max_length=500)
    url: str = ""
    resource_type: str = "webpage"  # webpage | bookmark | document | note
    description: str = ""
    content_text: str = ""
    tags: List[str] = Field(default_factory=list)
    collection_id: Optional[str] = None
    reading_status: str = "unread"
    source_status: str = "active"


class ResourceUpdatePayload(BaseModel):
    title: Optional[str] = None
    url: Optional[str] = None
    resource_type: Optional[str] = None
    description: Optional[str] = None
    content_text: Optional[str] = None
    tags: Optional[List[str]] = None
    reading_status: Optional[str] = None
    reading_progress_pct: Optional[int] = Field(default=None, ge=0, le=100)
    source_status: Optional[str] = None
    is_pinned: Optional[bool] = None
    is_archived: Optional[bool] = None
    is_shared: Optional[bool] = None
    change_summary: str = "Updated metadata/content"


class NoteCreatePayload(BaseModel):
    title: str = ""
    content: str = Field(min_length=1)


class AnnotationCreatePayload(BaseModel):
    passage_text: str = Field(min_length=1)
    note: str = ""
    color: str = "amber"
    location_label: str = ""


def _sync_tags(db: Session, workspace_id: str, resource: KnowledgeResource, tag_names: List[str]) -> List[str]:
    clean_names = sorted({t.strip().lower() for t in tag_names if t.strip()})
    db.query(ResourceTag).filter(ResourceTag.resource_id == resource.id).delete()
    for name in clean_names:
        tag = db.query(Tag).filter(Tag.workspace_id == workspace_id, Tag.name == name).first()
        if not tag:
            tag = Tag(workspace_id=workspace_id, name=name, color="slate")
            db.add(tag)
            db.flush()
        db.add(ResourceTag(resource_id=resource.id, tag_id=tag.id))
    return clean_names


def _serialize_resource(
    r: KnowledgeResource,
    coll_map: Dict[str, List[Dict[str, str]]],
    dup_counts: Dict[str, int],
    score: Optional[float] = None,
    match_reasons: Optional[List[str]] = None,
) -> Dict[str, Any]:
    tags = [tl.tag.name for tl in r.tag_links if tl.tag]
    return {
        "id": r.id,
        "resource_type": r.resource_type,
        "title": r.title,
        "url": r.url,
        "normalized_url": r.normalized_url,
        "domain": r.domain,
        "description": r.description,
        "content_text": r.content_text,
        "reading_status": r.reading_status,
        "reading_progress_pct": r.reading_progress_pct,
        "reading_time_minutes": r.reading_time_minutes,
        "source_status": r.source_status,
        "is_pinned": r.is_pinned,
        "is_archived": r.is_archived,
        "is_shared": r.is_shared,
        "version_number": r.version_number,
        "tags": sorted(tags),
        "collections": coll_map.get(r.id, []),
        "is_duplicate": bool(r.url_fingerprint) and dup_counts.get(r.url_fingerprint, 0) > 1,
        "search_score": round(score, 2) if score is not None else None,
        "match_reasons": match_reasons or [],
        "created_at": r.created_at.isoformat(),
        "updated_at": r.updated_at.isoformat(),
    }


def _load_coll_map(db: Session, workspace_id: str) -> Dict[str, List[Dict[str, str]]]:
    rows = (
        db.query(CollectionItem.resource_id, Collection.id, Collection.name)
        .join(Collection, Collection.id == CollectionItem.collection_id)
        .filter(Collection.workspace_id == workspace_id)
        .all()
    )
    out: Dict[str, List[Dict[str, str]]] = defaultdict(list)
    for res_id, cid, cname in rows:
        out[res_id].append({"id": cid, "name": cname})
    return out


@router.get("")
def list_resources(
    q: str = Query(default=""),
    resource_type: str = Query(default=""),
    reading_status: str = Query(default=""),
    source_status: str = Query(default=""),
    domain: str = Query(default=""),
    tag: str = Query(default=""),
    collection_id: str = Query(default=""),
    duplicates_only: bool = Query(default=False),
    include_archived: bool = Query(default=False),
    limit: int = Query(default=100, ge=1, le=500),
    offset: int = Query(default=0, ge=0),
    workspace: Workspace = Depends(get_active_workspace),
    db: Session = Depends(get_db),
) -> Dict[str, Any]:
    ws_id = workspace.id
    query_obj = (
        db.query(KnowledgeResource)
        .options(joinedload(KnowledgeResource.tag_links).joinedload(ResourceTag.tag))
        .filter(KnowledgeResource.workspace_id == ws_id)
    )
    if not include_archived:
        query_obj = query_obj.filter(KnowledgeResource.is_archived.is_(False))
    if resource_type.strip():
        query_obj = query_obj.filter(KnowledgeResource.resource_type == resource_type.strip())
    if reading_status.strip():
        query_obj = query_obj.filter(KnowledgeResource.reading_status == reading_status.strip())
    if source_status.strip():
        query_obj = query_obj.filter(KnowledgeResource.source_status == source_status.strip())
    if domain.strip():
        query_obj = query_obj.filter(KnowledgeResource.domain == domain.strip().lower())

    resources = query_obj.order_by(desc(KnowledgeResource.is_pinned), desc(KnowledgeResource.updated_at)).all()
    coll_map = _load_coll_map(db, ws_id)

    if collection_id.strip():
        resources = [r for r in resources if any(c["id"] == collection_id for c in coll_map.get(r.id, []))]
    if tag.strip():
        tl = tag.strip().lower()
        resources = [r for r in resources if any(t.tag.name.lower() == tl for t in r.tag_links if t.tag)]

    # Duplicate map across workspace
    dup_counts: Dict[str, int] = defaultdict(int)
    for r in resources:
        if r.url_fingerprint:
            dup_counts[r.url_fingerprint] += 1
    if duplicates_only:
        resources = [r for r in resources if r.url_fingerprint and dup_counts[r.url_fingerprint] > 1]

    # Pre-fetch notes/passages text for deterministic search indexing
    phrases, tokens = parse_query(q)
    notes_by_res: Dict[str, List[str]] = defaultdict(list)
    if phrases or tokens:
        for n in db.query(ResourceNote).filter(ResourceNote.workspace_id == ws_id, ResourceNote.resource_id.isnot(None)).all():
            notes_by_res[n.resource_id or ""].append(f"{n.title} {n.content}")
        for a in db.query(Annotation).filter(Annotation.workspace_id == ws_id).all():
            notes_by_res[a.resource_id].append(f"{a.passage_text} {a.note}")

    scored: List[tuple[float, KnowledgeResource, List[str]]] = []
    for r in resources:
        if phrases or tokens:
            t_names = [tl.tag.name for tl in r.tag_links if tl.tag]
            n_text = " ".join(notes_by_res.get(r.id, []))
            sc, reasons = score_resource(r, t_names, n_text, phrases, tokens)
            if sc <= 0:
                continue
            scored.append((sc, r, reasons))
        else:
            scored.append((0.0, r, []))

    if phrases or tokens:
        scored.sort(key=lambda item: (-item[0], item[1].updated_at), reverse=False)

    total = len(scored)
    page = scored[offset : offset + limit]

    all_tags = sorted({t.name for t in db.query(Tag).filter(Tag.workspace_id == ws_id).all()})
    all_domains = sorted({r.domain for r in resources if r.domain})

    return {
        "total": total,
        "limit": limit,
        "offset": offset,
        "query_meta": {"phrases": phrases, "tokens": tokens, "engine": "deterministic_keyword_token_v1"},
        "facets": {"tags": all_tags, "domains": all_domains},
        "items": [
            _serialize_resource(r, coll_map, dup_counts, sc if (phrases or tokens) else None, reasons)
            for sc, r, reasons in page
        ],
    }


@router.post("", status_code=status.HTTP_201_CREATED)
def create_resource(
    payload: ResourceCreatePayload,
    workspace: Workspace = Depends(get_active_workspace),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Dict[str, Any]:
    require_workspace_access(db, current_user, workspace.id, min_role="member")
    norm = normalize_url(payload.url) if payload.url.strip() else None
    domain = norm.domain if norm else "internal-note"

    res = KnowledgeResource(
        workspace_id=workspace.id,
        owner_user_id=current_user.id,
        resource_type=payload.resource_type,
        title=payload.title.strip(),
        url=payload.url.strip(),
        normalized_url=norm.normalized_url if norm else "",
        url_fingerprint=norm.fingerprint if norm else "",
        domain=domain,
        description=payload.description.strip(),
        content_text=payload.content_text.strip(),
        reading_status=payload.reading_status if payload.reading_status in {"unread", "in_progress", "completed"} else "unread",
        source_status=payload.source_status if payload.source_status in {"active", "needs_review", "verified", "deprecated"} else "active",
    )
    db.add(res)
    db.flush()

    clean_tags = _sync_tags(db, workspace.id, res, payload.tags)
    db.add(
        ResourceVersion(
            resource_id=res.id,
            version_number=1,
            title=res.title,
            description=res.description,
            content_text=res.content_text,
            edited_by_id=current_user.id,
            change_summary="Initial capture",
        )
    )
    if payload.collection_id:
        coll = db.query(Collection).filter(Collection.id == payload.collection_id, Collection.workspace_id == workspace.id).first()
        if coll:
            db.add(CollectionItem(collection_id=coll.id, resource_id=res.id))

    # Fire deterministic automation rules
    executions = dispatch_automation_event(
        db,
        workspace_id=workspace.id,
        event_type="resource.created",
        resource=res,
        tag_names=clean_tags,
    )
    log_analytics(db, workspace_id=workspace.id, event_type="resource_captured", domain=res.domain)
    log_audit(db, action="resource.created", actor_user_id=current_user.id, workspace_id=workspace.id, target_type="resource", target_id=res.id, detail={"title": res.title, "rules_matched": sum(1 for e in executions if e.status == "matched")})
    db.commit()

    db.refresh(res)
    res_full = (
        db.query(KnowledgeResource)
        .options(joinedload(KnowledgeResource.tag_links).joinedload(ResourceTag.tag))
        .filter(KnowledgeResource.id == res.id)
        .first()
    )
    coll_map = _load_coll_map(db, workspace.id)
    out = _serialize_resource(res_full or res, coll_map, {})
    out["automation_executions"] = len([e for e in executions if e.status == "matched"])
    return out


@router.get("/export")
def export_resources(
    format: str = Query(default="json"),  # json | csv | markdown
    workspace: Workspace = Depends(get_active_workspace),
    db: Session = Depends(get_db),
) -> Response:
    resources = (
        db.query(KnowledgeResource)
        .options(joinedload(KnowledgeResource.tag_links).joinedload(ResourceTag.tag))
        .filter(KnowledgeResource.workspace_id == workspace.id, KnowledgeResource.is_archived.is_(False))
        .order_by(desc(KnowledgeResource.created_at))
        .all()
    )
    coll_map = _load_coll_map(db, workspace.id)
    items = [_serialize_resource(r, coll_map, {}) for r in resources]

    if format == "csv":
        buf = io.StringIO()
        writer = csv.DictWriter(buf, fieldnames=["id", "title", "resource_type", "url", "domain", "reading_status", "tags", "created_at"])
        writer.writeheader()
        for it in items:
            writer.writerow({k: ",".join(it[k]) if isinstance(it[k], list) else it[k] for k in writer.fieldnames})
        return Response(content=buf.getvalue(), media_type="text/csv", headers={"Content-Disposition": 'attachment; filename="tabzero-vault.csv"'})

    if format == "markdown":
        lines = [f"# {workspace.name} — Knowledge Vault Export", ""]
        for it in items:
            lines.append(f"## {it['title']}")
            if it["url"]:
                lines.append(f"- URL: {it['url']}")
            lines.append(f"- Type: `{it['resource_type']}` | Status: `{it['reading_status']}` | Tags: {', '.join(it['tags']) or 'none'}")
            if it["description"]:
                lines.append(f"\n{it['description']}")
            lines.append("")
        return Response(content="\n".join(lines), media_type="text/markdown", headers={"Content-Disposition": 'attachment; filename="tabzero-vault.md"'})

    return Response(content=json.dumps({"workspace": workspace.name, "count": len(items), "resources": items}, indent=2), media_type="application/json", headers={"Content-Disposition": 'attachment; filename="tabzero-vault.json"'})


@router.get("/{resource_id}")
def get_resource_detail(
    resource_id: str,
    workspace: Workspace = Depends(get_active_workspace),
    db: Session = Depends(get_db),
) -> Dict[str, Any]:
    res = (
        db.query(KnowledgeResource)
        .options(joinedload(KnowledgeResource.tag_links).joinedload(ResourceTag.tag))
        .filter(KnowledgeResource.id == resource_id, KnowledgeResource.workspace_id == workspace.id)
        .first()
    )
    if not res:
        raise HTTPException(status_code=404, detail="Resource not found.")
    coll_map = _load_coll_map(db, workspace.id)
    notes = db.query(ResourceNote).filter(ResourceNote.resource_id == res.id).order_by(desc(ResourceNote.updated_at)).all()
    annotations = db.query(Annotation).filter(Annotation.resource_id == res.id).order_by(desc(Annotation.created_at)).all()
    versions = db.query(ResourceVersion).filter(ResourceVersion.resource_id == res.id).order_by(desc(ResourceVersion.version_number)).all()

    data = _serialize_resource(res, coll_map, {})
    data["notes"] = [{"id": n.id, "title": n.title, "content": n.content, "updated_at": n.updated_at.isoformat()} for n in notes]
    data["annotations"] = [
        {"id": a.id, "passage_text": a.passage_text, "note": a.note, "color": a.color, "location_label": a.location_label, "created_at": a.created_at.isoformat()}
        for a in annotations
    ]
    data["versions"] = [
        {"id": v.id, "version_number": v.version_number, "title": v.title, "change_summary": v.change_summary, "created_at": v.created_at.isoformat()}
        for v in versions
    ]
    return data


@router.patch("/{resource_id}")
def update_resource(
    resource_id: str,
    payload: ResourceUpdatePayload,
    workspace: Workspace = Depends(get_active_workspace),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Dict[str, Any]:
    require_workspace_access(db, current_user, workspace.id, min_role="member")
    res = db.query(KnowledgeResource).filter(KnowledgeResource.id == resource_id, KnowledgeResource.workspace_id == workspace.id).first()
    if not res:
        raise HTTPException(status_code=404, detail="Resource not found.")

    content_changed = False
    if payload.title is not None and payload.title.strip() != res.title:
        res.title = payload.title.strip()
        content_changed = True
    if payload.url is not None:
        res.url = payload.url.strip()
        norm = normalize_url(res.url) if res.url else None
        res.normalized_url = norm.normalized_url if norm else ""
        res.url_fingerprint = norm.fingerprint if norm else ""
        res.domain = norm.domain if norm else "internal-note"
    if payload.resource_type is not None:
        res.resource_type = payload.resource_type
    if payload.description is not None and payload.description != res.description:
        res.description = payload.description
        content_changed = True
    if payload.content_text is not None and payload.content_text != res.content_text:
        res.content_text = payload.content_text
        content_changed = True
    if payload.reading_status is not None and payload.reading_status in {"unread", "in_progress", "completed"}:
        res.reading_status = payload.reading_status
        if payload.reading_status == "completed":
            res.reading_progress_pct = 100
            res.last_read_at = utcnow()
    if payload.reading_progress_pct is not None:
        res.reading_progress_pct = payload.reading_progress_pct
    if payload.source_status is not None:
        res.source_status = payload.source_status
    if payload.is_pinned is not None:
        res.is_pinned = payload.is_pinned
    if payload.is_archived is not None:
        res.is_archived = payload.is_archived
    if payload.is_shared is not None:
        res.is_shared = payload.is_shared
    if payload.tags is not None:
        _sync_tags(db, workspace.id, res, payload.tags)

    if content_changed:
        res.version_number += 1
        db.add(
            ResourceVersion(
                resource_id=res.id,
                version_number=res.version_number,
                title=res.title,
                description=res.description,
                content_text=res.content_text,
                edited_by_id=current_user.id,
                change_summary=payload.change_summary,
            )
        )

    db.commit()
    return get_resource_detail(res.id, workspace, db)


@router.post("/{resource_id}/notes", status_code=status.HTTP_201_CREATED)
def add_note(
    resource_id: str,
    payload: NoteCreatePayload,
    workspace: Workspace = Depends(get_active_workspace),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Dict[str, Any]:
    require_workspace_access(db, current_user, workspace.id, min_role="member")
    res = db.query(KnowledgeResource).filter(KnowledgeResource.id == resource_id, KnowledgeResource.workspace_id == workspace.id).first()
    if not res:
        raise HTTPException(status_code=404, detail="Resource not found.")
    note = ResourceNote(
        workspace_id=workspace.id,
        resource_id=res.id,
        author_user_id=current_user.id,
        title=payload.title.strip(),
        content=payload.content.strip(),
    )
    db.add(note)
    db.commit()
    return {"id": note.id, "title": note.title, "content": note.content, "updated_at": note.updated_at.isoformat()}


@router.post("/{resource_id}/annotations", status_code=status.HTTP_201_CREATED)
def add_annotation(
    resource_id: str,
    payload: AnnotationCreatePayload,
    workspace: Workspace = Depends(get_active_workspace),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Dict[str, Any]:
    require_workspace_access(db, current_user, workspace.id, min_role="member")
    res = db.query(KnowledgeResource).filter(KnowledgeResource.id == resource_id, KnowledgeResource.workspace_id == workspace.id).first()
    if not res:
        raise HTTPException(status_code=404, detail="Resource not found.")
    ann = Annotation(
        workspace_id=workspace.id,
        resource_id=res.id,
        author_user_id=current_user.id,
        passage_text=payload.passage_text.strip(),
        note=payload.note.strip(),
        color=payload.color,
        location_label=payload.location_label.strip(),
    )
    db.add(ann)
    db.commit()
    return {
        "id": ann.id,
        "passage_text": ann.passage_text,
        "note": ann.note,
        "color": ann.color,
        "location_label": ann.location_label,
        "created_at": ann.created_at.isoformat(),
    }


@router.delete("/{resource_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_resource(
    resource_id: str,
    workspace: Workspace = Depends(get_active_workspace),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> None:
    require_workspace_access(db, current_user, workspace.id, min_role="member")
    res = db.query(KnowledgeResource).filter(KnowledgeResource.id == resource_id, KnowledgeResource.workspace_id == workspace.id).first()
    if not res:
        raise HTTPException(status_code=404, detail="Resource not found.")
    db.delete(res)
    db.commit()
