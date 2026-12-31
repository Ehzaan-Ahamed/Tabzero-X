from __future__ import annotations

from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Depends, HTTPException, Response, status
from pydantic import BaseModel, Field
from sqlalchemy import desc
from sqlalchemy.orm import Session, joinedload

from app.core.deps import get_active_workspace, get_current_user, require_workspace_access
from app.core.url_utils import normalize_url
from app.db.models import (
    Annotation,
    KnowledgeResource,
    ResearchFolder,
    ResearchProject,
    ResearchSource,
    ResourceNote,
    ResourceTag,
    User,
    Workspace,
)
from app.db.session import get_db
from app.services.audit_service import log_analytics, log_audit

router = APIRouter(prefix="/research", tags=["Research Workspace"])


class ProjectCreatePayload(BaseModel):
    name: str = Field(min_length=1, max_length=200)
    description: str = ""
    objective: str = ""
    status: str = "active"
    is_shared: bool = False


class ProjectUpdatePayload(BaseModel):
    name: Optional[str] = None
    description: Optional[str] = None
    objective: Optional[str] = None
    status: Optional[str] = None
    is_shared: Optional[bool] = None


class FolderCreatePayload(BaseModel):
    name: str = Field(min_length=1, max_length=120)


class SourceAttachPayload(BaseModel):
    resource_id: Optional[str] = None
    folder_id: Optional[str] = None
    source_role: str = "reference"
    # Allow capturing a brand-new URL source directly inside a research project
    title: Optional[str] = None
    url: Optional[str] = None
    description: str = ""


class ProjectNotePayload(BaseModel):
    title: str = ""
    content: str = Field(min_length=1)
    resource_id: Optional[str] = None


@router.get("/projects")
def list_projects(workspace: Workspace = Depends(get_active_workspace), db: Session = Depends(get_db)) -> List[Dict[str, Any]]:
    projects = (
        db.query(ResearchProject)
        .filter(ResearchProject.workspace_id == workspace.id)
        .order_by(desc(ResearchProject.updated_at))
        .all()
    )
    out = []
    for p in projects:
        src_count = db.query(ResearchSource).filter(ResearchSource.project_id == p.id).count()
        note_count = db.query(ResourceNote).filter(ResourceNote.project_id == p.id).count()
        folder_count = db.query(ResearchFolder).filter(ResearchFolder.project_id == p.id).count()
        out.append(
            {
                "id": p.id,
                "name": p.name,
                "description": p.description,
                "objective": p.objective,
                "status": p.status,
                "is_shared": p.is_shared,
                "source_count": src_count,
                "note_count": note_count,
                "folder_count": folder_count,
                "updated_at": p.updated_at.isoformat(),
                "created_at": p.created_at.isoformat(),
            }
        )
    return out


@router.post("/projects", status_code=status.HTTP_201_CREATED)
def create_project(
    payload: ProjectCreatePayload,
    workspace: Workspace = Depends(get_active_workspace),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Dict[str, Any]:
    require_workspace_access(db, current_user, workspace.id, min_role="member")
    p = ResearchProject(
        workspace_id=workspace.id,
        owner_user_id=current_user.id,
        name=payload.name.strip(),
        description=payload.description.strip(),
        objective=payload.objective.strip(),
        status=payload.status if payload.status in {"active", "paused", "completed", "archived"} else "active",
        is_shared=payload.is_shared,
    )
    db.add(p)
    db.flush()
    log_analytics(db, workspace_id=workspace.id, event_type="research_project_created")
    log_audit(db, action="research.project_created", actor_user_id=current_user.id, workspace_id=workspace.id, target_type="project", target_id=p.id, detail={"name": p.name})
    db.commit()
    return {
        "id": p.id,
        "name": p.name,
        "description": p.description,
        "objective": p.objective,
        "status": p.status,
        "is_shared": p.is_shared,
        "source_count": 0,
        "note_count": 0,
        "folder_count": 0,
        "updated_at": p.updated_at.isoformat(),
    }


@router.get("/projects/{project_id}")
def get_project_detail(
    project_id: str,
    workspace: Workspace = Depends(get_active_workspace),
    db: Session = Depends(get_db),
) -> Dict[str, Any]:
    p = db.query(ResearchProject).filter(ResearchProject.id == project_id, ResearchProject.workspace_id == workspace.id).first()
    if not p:
        raise HTTPException(status_code=404, detail="Research project not found.")
    folders = db.query(ResearchFolder).filter(ResearchFolder.project_id == p.id).order_by(ResearchFolder.sort_order, ResearchFolder.name).all()
    links = db.query(ResearchSource).filter(ResearchSource.project_id == p.id).order_by(desc(ResearchSource.added_at)).all()
    res_ids = [l.resource_id for l in links]
    resources = (
        db.query(KnowledgeResource)
        .options(joinedload(KnowledgeResource.tag_links).joinedload(ResourceTag.tag))
        .filter(KnowledgeResource.id.in_(res_ids))
        .all()
        if res_ids
        else []
    )
    rmap = {r.id: r for r in resources}
    annotations = db.query(Annotation).filter(Annotation.resource_id.in_(res_ids)).order_by(desc(Annotation.created_at)).all() if res_ids else []
    ann_map: Dict[str, List[Dict[str, Any]]] = {}
    for a in annotations:
        ann_map.setdefault(a.resource_id, []).append(
            {"id": a.id, "passage_text": a.passage_text, "note": a.note, "color": a.color, "location_label": a.location_label, "created_at": a.created_at.isoformat()}
        )

    notes = db.query(ResourceNote).filter(ResourceNote.project_id == p.id).order_by(desc(ResourceNote.updated_at)).all()

    sources = []
    for l in links:
        r = rmap.get(l.resource_id)
        if not r:
            continue
        sources.append(
            {
                "link_id": l.id,
                "folder_id": l.folder_id,
                "source_role": l.source_role,
                "added_at": l.added_at.isoformat(),
                "resource": {
                    "id": r.id,
                    "title": r.title,
                    "url": r.url,
                    "domain": r.domain,
                    "description": r.description,
                    "reading_status": r.reading_status,
                    "source_status": r.source_status,
                    "tags": sorted([tl.tag.name for tl in r.tag_links if tl.tag]),
                    "annotations": ann_map.get(r.id, []),
                },
            }
        )

    return {
        "id": p.id,
        "name": p.name,
        "description": p.description,
        "objective": p.objective,
        "status": p.status,
        "is_shared": p.is_shared,
        "folders": [{"id": f.id, "name": f.name, "sort_order": f.sort_order} for f in folders],
        "sources": sources,
        "notes": [
            {"id": n.id, "title": n.title, "content": n.content, "resource_id": n.resource_id, "updated_at": n.updated_at.isoformat()}
            for n in notes
        ],
        "updated_at": p.updated_at.isoformat(),
    }


@router.patch("/projects/{project_id}")
def update_project(
    project_id: str,
    payload: ProjectUpdatePayload,
    workspace: Workspace = Depends(get_active_workspace),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Dict[str, Any]:
    require_workspace_access(db, current_user, workspace.id, min_role="member")
    p = db.query(ResearchProject).filter(ResearchProject.id == project_id, ResearchProject.workspace_id == workspace.id).first()
    if not p:
        raise HTTPException(status_code=404, detail="Project not found.")
    if payload.name is not None:
        p.name = payload.name.strip()
    if payload.description is not None:
        p.description = payload.description.strip()
    if payload.objective is not None:
        p.objective = payload.objective.strip()
    if payload.status is not None and payload.status in {"active", "paused", "completed", "archived"}:
        p.status = payload.status
    if payload.is_shared is not None:
        p.is_shared = payload.is_shared
    db.commit()
    return {"id": p.id, "name": p.name, "status": p.status, "is_shared": p.is_shared}


@router.post("/projects/{project_id}/folders", status_code=status.HTTP_201_CREATED)
def create_folder(
    project_id: str,
    payload: FolderCreatePayload,
    workspace: Workspace = Depends(get_active_workspace),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Dict[str, Any]:
    require_workspace_access(db, current_user, workspace.id, min_role="member")
    p = db.query(ResearchProject).filter(ResearchProject.id == project_id, ResearchProject.workspace_id == workspace.id).first()
    if not p:
        raise HTTPException(status_code=404, detail="Project not found.")
    f = ResearchFolder(project_id=p.id, name=payload.name.strip())
    db.add(f)
    db.commit()
    return {"id": f.id, "name": f.name, "sort_order": f.sort_order}


@router.post("/projects/{project_id}/sources", status_code=status.HTTP_201_CREATED)
def attach_source(
    project_id: str,
    payload: SourceAttachPayload,
    workspace: Workspace = Depends(get_active_workspace),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Dict[str, Any]:
    require_workspace_access(db, current_user, workspace.id, min_role="member")
    p = db.query(ResearchProject).filter(ResearchProject.id == project_id, ResearchProject.workspace_id == workspace.id).first()
    if not p:
        raise HTTPException(status_code=404, detail="Project not found.")

    res = None
    if payload.resource_id:
        res = db.query(KnowledgeResource).filter(KnowledgeResource.id == payload.resource_id, KnowledgeResource.workspace_id == workspace.id).first()
        if not res:
            raise HTTPException(status_code=404, detail="Resource not found.")
    elif payload.url and payload.url.strip():
        norm = normalize_url(payload.url)
        res = KnowledgeResource(
            workspace_id=workspace.id,
            owner_user_id=current_user.id,
            resource_type="webpage",
            title=(payload.title or norm.domain).strip(),
            url=payload.url.strip(),
            normalized_url=norm.normalized_url,
            url_fingerprint=norm.fingerprint,
            domain=norm.domain,
            description=payload.description.strip(),
        )
        db.add(res)
        db.flush()
        log_analytics(db, workspace_id=workspace.id, event_type="resource_captured", domain=res.domain)
    else:
        raise HTTPException(status_code=400, detail="Provide either resource_id or url.")

    existing = db.query(ResearchSource).filter(ResearchSource.project_id == p.id, ResearchSource.resource_id == res.id).first()
    if not existing:
        existing = ResearchSource(
            project_id=p.id,
            folder_id=payload.folder_id or None,
            resource_id=res.id,
            source_role=payload.source_role,
        )
        db.add(existing)
    else:
        existing.folder_id = payload.folder_id or existing.folder_id
        existing.source_role = payload.source_role
    db.commit()
    return {"link_id": existing.id, "resource_id": res.id, "title": res.title}


@router.delete("/projects/{project_id}/sources/{resource_id}", status_code=status.HTTP_204_NO_CONTENT)
def detach_source(
    project_id: str,
    resource_id: str,
    workspace: Workspace = Depends(get_active_workspace),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> None:
    require_workspace_access(db, current_user, workspace.id, min_role="member")
    link = db.query(ResearchSource).filter(ResearchSource.project_id == project_id, ResearchSource.resource_id == resource_id).first()
    if link:
        db.delete(link)
        db.commit()


@router.post("/projects/{project_id}/notes", status_code=status.HTTP_201_CREATED)
def add_project_note(
    project_id: str,
    payload: ProjectNotePayload,
    workspace: Workspace = Depends(get_active_workspace),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Dict[str, Any]:
    require_workspace_access(db, current_user, workspace.id, min_role="member")
    p = db.query(ResearchProject).filter(ResearchProject.id == project_id, ResearchProject.workspace_id == workspace.id).first()
    if not p:
        raise HTTPException(status_code=404, detail="Project not found.")
    note = ResourceNote(
        workspace_id=workspace.id,
        project_id=p.id,
        resource_id=payload.resource_id or None,
        author_user_id=current_user.id,
        title=payload.title.strip(),
        content=payload.content.strip(),
    )
    db.add(note)
    log_analytics(db, workspace_id=workspace.id, event_type="research_note_added")
    db.commit()
    return {"id": note.id, "title": note.title, "content": note.content, "resource_id": note.resource_id, "updated_at": note.updated_at.isoformat()}


@router.get("/projects/{project_id}/export")
def export_project_markdown(
    project_id: str,
    workspace: Workspace = Depends(get_active_workspace),
    db: Session = Depends(get_db),
) -> Response:
    detail = get_project_detail(project_id, workspace, db)
    lines = [
        f"# Research Dossier: {detail['name']}",
        "",
        f"**Status:** {detail['status']}",
        "",
    ]
    if detail["objective"]:
        lines.extend(["## Objective", detail["objective"], ""])
    if detail["description"]:
        lines.extend(["## Overview", detail["description"], ""])
    lines.append("## Sources")
    for s in detail["sources"]:
        r = s["resource"]
        lines.append(f"- **[{r['title']}]({r['url'] or '#'})** (`{s['source_role']}`, `{r['reading_status']}`)")
        if r["description"]:
            lines.append(f"  - {r['description']}")
        for a in r["annotations"]:
            lines.append(f"  - > \"{a['passage_text']}\" {('— ' + a['note']) if a['note'] else ''}")
    lines.extend(["", "## Research Notes"])
    for n in detail["notes"]:
        lines.append(f"### {n['title'] or 'Note'}")
        lines.append(n["content"])
        lines.append("")
    return Response(
        content="\n".join(lines),
        media_type="text/markdown",
        headers={"Content-Disposition": f'attachment; filename="{detail["name"].replace(" ", "-")}.md"'},
    )


@router.delete("/projects/{project_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_project(
    project_id: str,
    workspace: Workspace = Depends(get_active_workspace),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> None:
    require_workspace_access(db, current_user, workspace.id, min_role="member")
    p = db.query(ResearchProject).filter(ResearchProject.id == project_id, ResearchProject.workspace_id == workspace.id).first()
    if not p:
        raise HTTPException(status_code=404, detail="Project not found.")
    db.delete(p)
    db.commit()
