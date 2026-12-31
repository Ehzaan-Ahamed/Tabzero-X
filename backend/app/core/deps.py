"""FastAPI authentication, API-key verification, RBAC, and tenant isolation dependencies."""
from __future__ import annotations

from typing import Optional

from fastapi import Depends, Header, HTTPException, Query, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.orm import Session

from app.core.security import decode_access_token, hash_token, utcnow
from app.db.models import ApiKey, OrganizationMembership, User, Workspace
from app.db.session import get_db

bearer_scheme = HTTPBearer(auto_error=False)

ROLE_RANK = {
    "viewer": 1,
    "member": 2,
    "admin": 3,
    "owner": 4,
}


def get_current_user(
    credentials: Optional[HTTPAuthorizationCredentials] = Depends(bearer_scheme),
    x_api_key: Optional[str] = Header(default=None, alias="X-API-Key"),
    db: Session = Depends(get_db),
) -> User:
    # Support Developer API Key authentication (`X-API-Key: tzx_live_...`)
    if x_api_key:
        key_hash = hash_token(x_api_key.strip())
        api_key = db.query(ApiKey).filter(ApiKey.key_hash == key_hash, ApiKey.is_active.is_(True)).first()
        if not api_key:
            raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid or revoked API key.")
        user = db.query(User).filter(User.id == api_key.user_id, User.is_active.is_(True)).first()
        if not user:
            raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="API key owner is inactive.")
        api_key.request_count += 1
        api_key.last_used_at = utcnow()
        db.commit()
        return user

    if not credentials or credentials.scheme.lower() != "bearer":
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Authentication required.")

    payload = decode_access_token(credentials.credentials)
    if not payload:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid or expired access token.")

    user = db.query(User).filter(User.id == payload["sub"], User.is_active.is_(True)).first()
    if not user:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="User not found or inactive.")
    return user


def resolve_workspace_role(db: Session, user: User, workspace: Workspace) -> Optional[str]:
    """Return the user's effective role in a workspace, or None if unauthorized."""
    if workspace.organization_id is None:
        return "owner" if workspace.owner_user_id == user.id else None
    membership = (
        db.query(OrganizationMembership)
        .filter(
            OrganizationMembership.organization_id == workspace.organization_id,
            OrganizationMembership.user_id == user.id,
        )
        .first()
    )
    return membership.role if membership else None


def require_workspace_access(
    db: Session,
    user: User,
    workspace_id: str,
    min_role: str = "viewer",
) -> tuple[Workspace, str]:
    workspace = db.query(Workspace).filter(Workspace.id == workspace_id).first()
    if not workspace:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Workspace not found.")
    role = resolve_workspace_role(db, user, workspace)
    if not role:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Access denied to this workspace.")
    if ROLE_RANK.get(role, 0) < ROLE_RANK.get(min_role, 1):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=f"Insufficient permissions. Required role: {min_role}.",
        )
    return workspace, role


def get_active_workspace(
    workspace_id: Optional[str] = Query(default=None),
    x_workspace_id: Optional[str] = Header(default=None, alias="X-Workspace-Id"),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Workspace:
    chosen = workspace_id or x_workspace_id
    if chosen:
        ws, _ = require_workspace_access(db, current_user, chosen, min_role="viewer")
        return ws

    ws = (
        db.query(Workspace)
        .filter(Workspace.owner_user_id == current_user.id, Workspace.is_default.is_(True))
        .first()
    )
    if not ws:
        ws = db.query(Workspace).filter(Workspace.owner_user_id == current_user.id).first()
    if not ws:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="No accessible workspace found.")
    return ws


def require_org_role(
    db: Session,
    user: User,
    organization_id: str,
    min_role: str = "member",
) -> OrganizationMembership:
    membership = (
        db.query(OrganizationMembership)
        .filter(
            OrganizationMembership.organization_id == organization_id,
            OrganizationMembership.user_id == user.id,
        )
        .first()
    )
    if not membership:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Not a member of this organization.")
    if ROLE_RANK.get(membership.role, 0) < ROLE_RANK.get(min_role, 1):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=f"Organization role '{min_role}' or higher required.",
        )
    return membership
