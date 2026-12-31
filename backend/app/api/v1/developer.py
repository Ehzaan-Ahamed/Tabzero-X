from __future__ import annotations

import secrets
from typing import Any, Dict, List

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field
from sqlalchemy import desc
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.deps import get_active_workspace, get_current_user, require_workspace_access
from app.core.security import encrypt_secret, generate_api_key
from app.db.models import ApiKey, User, Webhook, WebhookDelivery, Workspace
from app.db.session import get_db
from app.services.audit_service import log_audit

router = APIRouter(prefix="/developer", tags=["Developer API Portal"])


class ApiKeyCreatePayload(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    scopes: List[str] = Field(default_factory=lambda: ["resources:read", "resources:write", "browser:sync"])


class WebhookCreatePayload(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    target_url: str = Field(min_length=8)
    events: List[str] = Field(default_factory=lambda: ["resource.created", "session.saved"])


@router.get("/overview")
def developer_overview(
    workspace: Workspace = Depends(get_active_workspace),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Dict[str, Any]:
    settings = get_settings()
    keys = (
        db.query(ApiKey)
        .filter(ApiKey.user_id == current_user.id, ApiKey.workspace_id == workspace.id)
        .order_by(desc(ApiKey.created_at))
        .all()
    )
    webhooks = db.query(Webhook).filter(Webhook.workspace_id == workspace.id).order_by(desc(Webhook.created_at)).all()
    return {
        "api_prefix": settings.api_v1_prefix,
        "rate_limit_per_minute": settings.rate_limit_requests_per_minute,
        "auth_methods": ["Authorization: Bearer <jwt>", "X-API-Key: tzx_live_<key>"],
        "api_keys": [
            {
                "id": k.id,
                "name": k.name,
                "key_prefix": k.key_prefix,
                "scopes": k.scopes_json or [],
                "is_active": k.is_active,
                "request_count": k.request_count,
                "last_used_at": k.last_used_at.isoformat() if k.last_used_at else None,
                "created_at": k.created_at.isoformat(),
            }
            for k in keys
        ],
        "webhooks": [
            {
                "id": w.id,
                "name": w.name,
                "target_url": w.target_url,
                "events": w.events_json or [],
                "is_active": w.is_active,
                "last_status_code": w.last_status_code,
                "last_delivered_at": w.last_delivered_at.isoformat() if w.last_delivered_at else None,
            }
            for w in webhooks
        ],
    }


@router.post("/api-keys", status_code=status.HTTP_201_CREATED)
def create_api_key(
    payload: ApiKeyCreatePayload,
    workspace: Workspace = Depends(get_active_workspace),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Dict[str, Any]:
    require_workspace_access(db, current_user, workspace.id, min_role="member")
    plaintext, prefix, key_hash = generate_api_key()
    key = ApiKey(
        user_id=current_user.id,
        workspace_id=workspace.id,
        name=payload.name.strip(),
        key_prefix=prefix,
        key_hash=key_hash,
        scopes_json=payload.scopes,
    )
    db.add(key)
    db.flush()
    log_audit(db, action="developer.api_key_created", actor_user_id=current_user.id, workspace_id=workspace.id, target_type="api_key", target_id=key.id, detail={"name": key.name, "prefix": prefix})
    db.commit()
    return {
        "id": key.id,
        "name": key.name,
        "key_prefix": prefix,
        "plaintext_key": plaintext,  # Shown ONCE on creation; only SHA-256 hash stored.
        "scopes": key.scopes_json,
    }


@router.delete("/api-keys/{key_id}", status_code=status.HTTP_204_NO_CONTENT)
def revoke_api_key(
    key_id: str,
    workspace: Workspace = Depends(get_active_workspace),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> None:
    key = db.query(ApiKey).filter(ApiKey.id == key_id, ApiKey.user_id == current_user.id, ApiKey.workspace_id == workspace.id).first()
    if not key:
        raise HTTPException(status_code=404, detail="API key not found.")
    key.is_active = False
    log_audit(db, action="developer.api_key_revoked", actor_user_id=current_user.id, workspace_id=workspace.id, target_type="api_key", target_id=key.id)
    db.commit()


@router.post("/webhooks", status_code=status.HTTP_201_CREATED)
def create_webhook(
    payload: WebhookCreatePayload,
    workspace: Workspace = Depends(get_active_workspace),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Dict[str, Any]:
    require_workspace_access(db, current_user, workspace.id, min_role="member")
    if not payload.target_url.startswith(("https://", "http://")):
        raise HTTPException(status_code=400, detail="Webhook URL must begin with https:// or http://")
    signing_secret = f"whsec_{secrets.token_urlsafe(24)}"
    wh = Webhook(
        workspace_id=workspace.id,
        name=payload.name.strip(),
        target_url=payload.target_url.strip(),
        events_json=payload.events,
        encrypted_secret=encrypt_secret(signing_secret),
    )
    db.add(wh)
    db.commit()
    return {
        "id": wh.id,
        "name": wh.name,
        "target_url": wh.target_url,
        "events": wh.events_json,
        "signing_secret": signing_secret,  # Shown once for HMAC verification
    }


@router.delete("/webhooks/{webhook_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_webhook(
    webhook_id: str,
    workspace: Workspace = Depends(get_active_workspace),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> None:
    require_workspace_access(db, current_user, workspace.id, min_role="member")
    wh = db.query(Webhook).filter(Webhook.id == webhook_id, Webhook.workspace_id == workspace.id).first()
    if not wh:
        raise HTTPException(status_code=404, detail="Webhook not found.")
    db.delete(wh)
    db.commit()


@router.get("/webhooks/{webhook_id}/deliveries")
def list_deliveries(
    webhook_id: str,
    workspace: Workspace = Depends(get_active_workspace),
    db: Session = Depends(get_db),
) -> List[Dict[str, Any]]:
    wh = db.query(Webhook).filter(Webhook.id == webhook_id, Webhook.workspace_id == workspace.id).first()
    if not wh:
        raise HTTPException(status_code=404, detail="Webhook not found.")
    rows = db.query(WebhookDelivery).filter(WebhookDelivery.webhook_id == wh.id).order_by(desc(WebhookDelivery.delivered_at)).limit(30).all()
    return [
        {"id": r.id, "event_type": r.event_type, "status_code": r.status_code, "success": r.success, "error_message": r.error_message, "delivered_at": r.delivered_at.isoformat()}
        for r in rows
    ]
