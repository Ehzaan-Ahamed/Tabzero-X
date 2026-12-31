from __future__ import annotations

import re
from datetime import timedelta
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel, EmailStr, Field
from sqlalchemy import desc
from sqlalchemy.orm import Session

from app.core.deps import get_active_workspace, get_current_user, require_org_role, require_workspace_access
from app.core.security import generate_invite_token, hash_token, utcnow
from app.db.models import (
    AuditEvent,
    Collection,
    Comment,
    Invitation,
    Organization,
    OrganizationMembership,
    ResearchProject,
    Team,
    User,
    Workspace,
)
from app.db.session import get_db
from app.services.audit_service import log_audit

router = APIRouter(prefix="/teams", tags=["Team Knowledge Workspace"])


class OrgCreatePayload(BaseModel):
    name: str = Field(min_length=2, max_length=180)
    description: str = ""


class TeamCreatePayload(BaseModel):
    organization_id: str
    name: str = Field(min_length=2, max_length=120)
    description: str = ""


class InviteMemberPayload(BaseModel):
    organization_id: str
    email: EmailStr
    role: str = "member"


class RoleUpdatePayload(BaseModel):
    role: str


class AcceptInvitePayload(BaseModel):
    token: str


class CommentCreatePayload(BaseModel):
    entity_type: str  # resource | collection | project
    entity_id: str
    body: str = Field(min_length=1, max_length=4000)


def _slugify(name: str) -> str:
    base = re.sub(r"[^a-z0-9]+", "-", name.lower()).strip("-") or "org"
    return base[:60]


@router.get("/organizations")
def list_my_organizations(current_user: User = Depends(get_current_user), db: Session = Depends(get_db)) -> List[Dict[str, Any]]:
    memberships = db.query(OrganizationMembership).filter(OrganizationMembership.user_id == current_user.id).all()
    if not memberships:
        return []
    org_ids = [m.organization_id for m in memberships]
    orgs = db.query(Organization).filter(Organization.id.in_(org_ids)).all()
    role_map = {m.organization_id: m.role for m in memberships}
    out = []
    for o in orgs:
        ws = db.query(Workspace).filter(Workspace.organization_id == o.id).first()
        member_count = db.query(OrganizationMembership).filter(OrganizationMembership.organization_id == o.id).count()
        team_count = db.query(Team).filter(Team.organization_id == o.id).count()
        out.append(
            {
                "id": o.id,
                "name": o.name,
                "slug": o.slug,
                "description": o.description,
                "my_role": role_map.get(o.id, "viewer"),
                "workspace_id": ws.id if ws else None,
                "member_count": member_count,
                "team_count": team_count,
                "data_retention_days": o.data_retention_days,
                "allow_external_sharing": o.allow_external_sharing,
            }
        )
    return out


@router.post("/organizations", status_code=status.HTTP_201_CREATED)
def create_organization(
    payload: OrgCreatePayload,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Dict[str, Any]:
    base_slug = _slugify(payload.name)
    slug = base_slug
    counter = 1
    while db.query(Organization).filter(Organization.slug == slug).first():
        counter += 1
        slug = f"{base_slug}-{counter}"

    org = Organization(
        name=payload.name.strip(),
        slug=slug,
        description=payload.description.strip(),
        created_by_id=current_user.id,
    )
    db.add(org)
    db.flush()

    db.add(OrganizationMembership(organization_id=org.id, user_id=current_user.id, role="owner"))
    org_ws = Workspace(
        name=f"{org.name} Workspace",
        kind="organization",
        description=f"Shared enterprise workspace for {org.name}.",
        owner_user_id=current_user.id,
        organization_id=org.id,
        is_default=False,
    )
    db.add(org_ws)
    db.flush()
    log_audit(db, action="organization.created", actor_user_id=current_user.id, workspace_id=org_ws.id, organization_id=org.id, target_type="organization", target_id=org.id, detail={"name": org.name})
    db.commit()
    return {"id": org.id, "name": org.name, "slug": org.slug, "workspace_id": org_ws.id, "my_role": "owner"}


@router.get("/organizations/{org_id}")
def get_organization_detail(
    org_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Dict[str, Any]:
    membership = require_org_role(db, current_user, org_id, min_role="viewer")
    org = db.query(Organization).filter(Organization.id == org_id).first()
    if not org:
        raise HTTPException(status_code=404, detail="Organization not found.")

    ws = db.query(Workspace).filter(Workspace.organization_id == org.id).first()
    memberships = db.query(OrganizationMembership).filter(OrganizationMembership.organization_id == org.id).all()
    users = db.query(User).filter(User.id.in_([m.user_id for m in memberships])).all()
    umap = {u.id: u for u in users}
    teams = db.query(Team).filter(Team.organization_id == org.id).all()
    invitations = db.query(Invitation).filter(Invitation.organization_id == org.id, Invitation.status == "pending").all()

    shared_collections = (
        db.query(Collection).filter(Collection.workspace_id == ws.id, Collection.is_shared.is_(True)).all()
        if ws
        else []
    )
    shared_projects = (
        db.query(ResearchProject).filter(ResearchProject.workspace_id == ws.id, ResearchProject.is_shared.is_(True)).all()
        if ws
        else []
    )
    activity = (
        db.query(AuditEvent).filter(AuditEvent.organization_id == org.id).order_by(desc(AuditEvent.created_at)).limit(25).all()
    )

    return {
        "id": org.id,
        "name": org.name,
        "slug": org.slug,
        "description": org.description,
        "my_role": membership.role,
        "workspace_id": ws.id if ws else None,
        "data_retention_days": org.data_retention_days,
        "allow_external_sharing": org.allow_external_sharing,
        "members": [
            {
                "membership_id": m.id,
                "user_id": m.user_id,
                "email": umap[m.user_id].email if m.user_id in umap else "",
                "full_name": umap[m.user_id].full_name if m.user_id in umap else "Unknown",
                "role": m.role,
                "joined_at": m.joined_at.isoformat(),
            }
            for m in memberships
        ],
        "teams": [{"id": t.id, "name": t.name, "description": t.description} for t in teams],
        "invitations": [
            {"id": i.id, "email": i.email, "role": i.role, "status": i.status, "expires_at": i.expires_at.isoformat()}
            for i in invitations
        ],
        "shared_collections": [{"id": c.id, "name": c.name, "share_permission": c.share_permission} for c in shared_collections],
        "shared_projects": [{"id": p.id, "name": p.name, "status": p.status} for p in shared_projects],
        "activity": [
            {"id": a.id, "action": a.action, "target_type": a.target_type, "detail": a.detail_json, "created_at": a.created_at.isoformat()}
            for a in activity
        ],
    }


@router.post("/subteams", status_code=status.HTTP_201_CREATED)
def create_subteam(
    payload: TeamCreatePayload,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Dict[str, Any]:
    require_org_role(db, current_user, payload.organization_id, min_role="admin")
    t = Team(organization_id=payload.organization_id, name=payload.name.strip(), description=payload.description.strip())
    db.add(t)
    log_audit(db, action="team.created", actor_user_id=current_user.id, organization_id=payload.organization_id, target_type="team", detail={"name": t.name})
    db.commit()
    return {"id": t.id, "name": t.name, "description": t.description}


@router.post("/invitations", status_code=status.HTTP_201_CREATED)
def invite_member(
    payload: InviteMemberPayload,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Dict[str, Any]:
    require_org_role(db, current_user, payload.organization_id, min_role="admin")
    role = payload.role if payload.role in {"viewer", "member", "admin"} else "member"
    raw_token, token_hash = generate_invite_token()
    inv = Invitation(
        organization_id=payload.organization_id,
        email=payload.email.lower().strip(),
        role=role,
        token_hash=token_hash,
        invited_by_id=current_user.id,
        expires_at=utcnow() + timedelta(days=7),
    )
    db.add(inv)
    log_audit(db, action="organization.invited_member", actor_user_id=current_user.id, organization_id=payload.organization_id, detail={"email": inv.email, "role": role})
    db.commit()
    # Returned once for copy-link onboarding (no outbound email server assumed in local setups).
    return {"id": inv.id, "email": inv.email, "role": inv.role, "invite_token": raw_token, "expires_at": inv.expires_at.isoformat()}


@router.post("/invitations/accept")
def accept_invitation(
    payload: AcceptInvitePayload,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Dict[str, Any]:
    thash = hash_token(payload.token.strip())
    inv = db.query(Invitation).filter(Invitation.token_hash == thash, Invitation.status == "pending").first()
    if not inv:
        raise HTTPException(status_code=404, detail="Invitation not found or already used.")
    existing = (
        db.query(OrganizationMembership)
        .filter(OrganizationMembership.organization_id == inv.organization_id, OrganizationMembership.user_id == current_user.id)
        .first()
    )
    if not existing:
        db.add(OrganizationMembership(organization_id=inv.organization_id, user_id=current_user.id, role=inv.role))
    inv.status = "accepted"
    log_audit(db, action="organization.invitation_accepted", actor_user_id=current_user.id, organization_id=inv.organization_id, detail={"email": current_user.email})
    db.commit()
    return {"organization_id": inv.organization_id, "role": inv.role, "status": "accepted"}


@router.patch("/organizations/{org_id}/members/{member_user_id}")
def update_member_role(
    org_id: str,
    member_user_id: str,
    payload: RoleUpdatePayload,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Dict[str, Any]:
    require_org_role(db, current_user, org_id, min_role="admin")
    if payload.role not in {"viewer", "member", "admin", "owner"}:
        raise HTTPException(status_code=400, detail="Invalid role.")
    m = (
        db.query(OrganizationMembership)
        .filter(OrganizationMembership.organization_id == org_id, OrganizationMembership.user_id == member_user_id)
        .first()
    )
    if not m:
        raise HTTPException(status_code=404, detail="Member not found.")
    m.role = payload.role
    log_audit(db, action="organization.role_updated", actor_user_id=current_user.id, organization_id=org_id, target_type="user", target_id=member_user_id, detail={"role": payload.role})
    db.commit()
    return {"user_id": member_user_id, "role": m.role}


@router.get("/comments")
def list_comments(
    entity_type: str = Query(...),
    entity_id: str = Query(...),
    workspace: Workspace = Depends(get_active_workspace),
    db: Session = Depends(get_db),
) -> List[Dict[str, Any]]:
    comments = (
        db.query(Comment)
        .filter(Comment.workspace_id == workspace.id, Comment.entity_type == entity_type, Comment.entity_id == entity_id)
        .order_by(Comment.created_at)
        .all()
    )
    uids = {c.author_user_id for c in comments}
    umap = {u.id: u.full_name for u in db.query(User).filter(User.id.in_(uids)).all()} if uids else {}
    return [
        {
            "id": c.id,
            "body": c.body,
            "author_name": umap.get(c.author_user_id, "Member"),
            "created_at": c.created_at.isoformat(),
        }
        for c in comments
    ]


@router.post("/comments", status_code=status.HTTP_201_CREATED)
def add_comment(
    payload: CommentCreatePayload,
    workspace: Workspace = Depends(get_active_workspace),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Dict[str, Any]:
    require_workspace_access(db, current_user, workspace.id, min_role="member")
    c = Comment(
        workspace_id=workspace.id,
        entity_type=payload.entity_type,
        entity_id=payload.entity_id,
        author_user_id=current_user.id,
        body=payload.body.strip(),
    )
    db.add(c)
    db.commit()
    return {"id": c.id, "body": c.body, "author_name": current_user.full_name, "created_at": c.created_at.isoformat()}
