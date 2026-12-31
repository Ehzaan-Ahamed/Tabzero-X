from __future__ import annotations

from typing import Any, Dict, List

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, EmailStr, Field
from sqlalchemy.orm import Session

from app.core.deps import get_active_workspace, get_current_user, resolve_workspace_role
from app.core.security import create_access_token, hash_password, verify_password
from app.db.models import Organization, OrganizationMembership, User, Workspace
from app.db.session import get_db
from app.services.audit_service import log_audit
from app.services.seed_service import load_sample_workspace_data

router = APIRouter(prefix="/auth", tags=["Authentication"])


class RegisterRequest(BaseModel):
    email: EmailStr
    password: str = Field(min_length=8, max_length=128)
    full_name: str = Field(min_length=1, max_length=160)
    job_title: str = Field(default="", max_length=120)


class LoginRequest(BaseModel):
    email: EmailStr
    password: str = Field(min_length=1, max_length=128)


class ChangePasswordRequest(BaseModel):
    current_password: str
    new_password: str = Field(min_length=8, max_length=128)


class UpdateProfileRequest(BaseModel):
    full_name: str | None = Field(default=None, min_length=1, max_length=160)
    job_title: str | None = Field(default=None, max_length=120)
    preferences_json: Dict[str, Any] | None = None


def _serialize_user_context(db: Session, user: User) -> Dict[str, Any]:
    personal = db.query(Workspace).filter(Workspace.owner_user_id == user.id, Workspace.organization_id.is_(None)).all()
    memberships = db.query(OrganizationMembership).filter(OrganizationMembership.user_id == user.id).all()
    org_ids = [m.organization_id for m in memberships]
    orgs = db.query(Organization).filter(Organization.id.in_(org_ids)).all() if org_ids else []
    org_workspaces = db.query(Workspace).filter(Workspace.organization_id.in_(org_ids)).all() if org_ids else []

    workspaces: List[Dict[str, Any]] = []
    for w in personal + org_workspaces:
        workspaces.append(
            {
                "id": w.id,
                "name": w.name,
                "kind": w.kind,
                "description": w.description,
                "organization_id": w.organization_id,
                "is_default": w.is_default,
                "role": resolve_workspace_role(db, user, w),
            }
        )

    role_map = {m.organization_id: m.role for m in memberships}
    return {
        "user": {
            "id": user.id,
            "email": user.email,
            "full_name": user.full_name,
            "job_title": user.job_title,
            "preferences_json": user.preferences_json or {},
            "created_at": user.created_at.isoformat(),
        },
        "workspaces": workspaces,
        "organizations": [
            {"id": o.id, "name": o.name, "slug": o.slug, "role": role_map.get(o.id, "viewer")} for o in orgs
        ],
    }


@router.post("/register", status_code=status.HTTP_201_CREATED)
def register(payload: RegisterRequest, db: Session = Depends(get_db)) -> Dict[str, Any]:
    email = payload.email.lower().strip()
    existing = db.query(User).filter(User.email == email).first()
    if existing:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="An account with this email already exists.")

    user = User(
        email=email,
        full_name=payload.full_name.strip(),
        job_title=payload.job_title.strip(),
        password_hash=hash_password(payload.password),
    )
    db.add(user)
    db.flush()

    personal_ws = Workspace(
        name="Personal Workspace",
        kind="personal",
        description="Private browser, research, and knowledge workspace.",
        owner_user_id=user.id,
        organization_id=None,
        is_default=True,
    )
    db.add(personal_ws)
    db.flush()
    log_audit(db, action="user.registered", actor_user_id=user.id, workspace_id=personal_ws.id, target_type="user", target_id=user.id)
    db.commit()

    token = create_access_token(subject=user.id, extra_claims={"email": user.email})
    ctx = _serialize_user_context(db, user)
    return {"access_token": token, "token_type": "bearer", **ctx}


@router.post("/login")
def login(payload: LoginRequest, db: Session = Depends(get_db)) -> Dict[str, Any]:
    email = payload.email.lower().strip()
    user = db.query(User).filter(User.email == email).first()
    if not user or not verify_password(payload.password, user.password_hash):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid email or password.")
    if not user.is_active:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Account is disabled.")

    token = create_access_token(subject=user.id, extra_claims={"email": user.email})
    log_audit(db, action="user.logged_in", actor_user_id=user.id, target_type="user", target_id=user.id)
    db.commit()
    return {"access_token": token, "token_type": "bearer", **_serialize_user_context(db, user)}


@router.get("/me")
def me(current_user: User = Depends(get_current_user), db: Session = Depends(get_db)) -> Dict[str, Any]:
    return _serialize_user_context(db, current_user)


@router.patch("/me")
def update_me(
    payload: UpdateProfileRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Dict[str, Any]:
    if payload.full_name is not None:
        current_user.full_name = payload.full_name.strip()
    if payload.job_title is not None:
        current_user.job_title = payload.job_title.strip()
    if payload.preferences_json is not None:
        merged = dict(current_user.preferences_json or {})
        merged.update(payload.preferences_json)
        current_user.preferences_json = merged
    db.commit()
    return _serialize_user_context(db, current_user)


@router.post("/change-password")
def change_password(
    payload: ChangePasswordRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Dict[str, Any]:
    if not verify_password(payload.current_password, current_user.password_hash):
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Current password is incorrect.")
    current_user.password_hash = hash_password(payload.new_password)
    log_audit(db, action="user.password_changed", actor_user_id=current_user.id, target_type="user", target_id=current_user.id)
    db.commit()
    return {"status": "password_updated"}


@router.post("/load-sample-data")
def load_sample_data(
    workspace: Workspace = Depends(get_active_workspace),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Dict[str, Any]:
    """Explicit opt-in loader for clearly labeled sample workspace data."""
    result = load_sample_workspace_data(db, workspace.id, current_user.id)
    return result
