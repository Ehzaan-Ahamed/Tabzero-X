from __future__ import annotations

import json
from typing import Any, Dict, List

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.core.deps import get_active_workspace, get_current_user, require_workspace_access
from app.core.security import decrypt_secret, encrypt_secret, utcnow
from app.db.models import IntegrationConnection, User, Workspace
from app.db.session import get_db
from app.services.audit_service import log_audit
from app.services.integration_service import CATALOG_MAP, INTEGRATION_CATALOG, test_integration_connection

router = APIRouter(prefix="/integrations", tags=["Integration Center"])


class ConfigureIntegrationPayload(BaseModel):
    config: Dict[str, Any] = Field(default_factory=dict)
    credentials: Dict[str, str] = Field(default_factory=dict)


@router.get("")
def list_integrations(workspace: Workspace = Depends(get_active_workspace), db: Session = Depends(get_db)) -> List[Dict[str, Any]]:
    conns = db.query(IntegrationConnection).filter(IntegrationConnection.workspace_id == workspace.id).all()
    cmap = {c.provider: c for c in conns}
    out = []
    for spec in INTEGRATION_CATALOG:
        conn = cmap.get(spec["provider"])
        out.append(
            {
                **spec,
                "status": conn.status if conn else "not_configured",
                "config": conn.config_json if conn else {},
                "has_credentials": bool(conn and conn.encrypted_credentials),
                "last_tested_at": conn.last_tested_at.isoformat() if (conn and conn.last_tested_at) else None,
                "last_error": conn.last_error if conn else "",
            }
        )
    return out


@router.post("/{provider}/configure")
def configure_integration(
    provider: str,
    payload: ConfigureIntegrationPayload,
    workspace: Workspace = Depends(get_active_workspace),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Dict[str, Any]:
    require_workspace_access(db, current_user, workspace.id, min_role="member")
    if provider not in CATALOG_MAP:
        raise HTTPException(status_code=404, detail=f"Unknown integration provider '{provider}'.")

    conn = (
        db.query(IntegrationConnection)
        .filter(IntegrationConnection.workspace_id == workspace.id, IntegrationConnection.provider == provider)
        .first()
    )
    if not conn:
        conn = IntegrationConnection(workspace_id=workspace.id, provider=provider)
        db.add(conn)

    conn.config_json = payload.config
    clean_creds = {k: v for k, v in payload.credentials.items() if v and v.strip()}
    if clean_creds:
        conn.encrypted_credentials = encrypt_secret(json.dumps(clean_creds))
    conn.status = "configured" if (clean_creds or payload.config) else "not_configured"
    conn.last_error = ""
    conn.updated_by_id = current_user.id
    log_audit(db, action="integration.configured", actor_user_id=current_user.id, workspace_id=workspace.id, target_type="integration", target_id=provider)
    db.commit()
    return {"provider": provider, "status": conn.status, "has_credentials": bool(conn.encrypted_credentials)}


@router.post("/{provider}/test")
def test_integration(
    provider: str,
    workspace: Workspace = Depends(get_active_workspace),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Dict[str, Any]:
    require_workspace_access(db, current_user, workspace.id, min_role="member")
    if provider not in CATALOG_MAP:
        raise HTTPException(status_code=404, detail="Unknown integration provider.")
    conn = (
        db.query(IntegrationConnection)
        .filter(IntegrationConnection.workspace_id == workspace.id, IntegrationConnection.provider == provider)
        .first()
    )
    creds: Dict[str, str] = {}
    if conn and conn.encrypted_credentials:
        raw = decrypt_secret(conn.encrypted_credentials)
        creds = json.loads(raw) if raw else {}
    config = conn.config_json if conn else {}

    result = test_integration_connection(provider, creds, config)
    if conn:
        conn.status = result["status"]
        conn.last_tested_at = utcnow()
        conn.last_error = "" if result["ok"] else result["message"]
        db.commit()
    return {"provider": provider, **result}


@router.delete("/{provider}")
def disconnect_integration(
    provider: str,
    workspace: Workspace = Depends(get_active_workspace),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Dict[str, Any]:
    require_workspace_access(db, current_user, workspace.id, min_role="member")
    conn = (
        db.query(IntegrationConnection)
        .filter(IntegrationConnection.workspace_id == workspace.id, IntegrationConnection.provider == provider)
        .first()
    )
    if conn:
        db.delete(conn)
        db.commit()
    return {"provider": provider, "status": "not_configured"}
