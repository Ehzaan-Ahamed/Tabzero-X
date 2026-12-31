"""Comprehensive pytest suite covering deterministic engines, auth, RBAC, tenant isolation, and all core modules."""
from __future__ import annotations

import os
import tempfile

import pytest
from fastapi.testclient import TestClient

# Point DB to a clean isolated temp SQLite file before importing app
_tmp_db = tempfile.NamedTemporaryFile(suffix=".db", delete=False)
_tmp_db.close()
os.environ["DATABASE_URL"] = f"sqlite:///{_tmp_db.name}"
os.environ["SECRET_KEY"] = "test-secret-key-for-tabzero-x-pytest-suite-only-012345"
os.environ["RATE_LIMIT_REQUESTS_PER_MINUTE"] = "2000"

from app.core.url_utils import classify_domain_deterministic, jaccard_similarity, levenshtein_distance, normalize_url, tokenize_text
from app.db.base import Base
from app.db.session import engine
from app.main import app


@pytest.fixture(scope="module")
def client():
    Base.metadata.drop_all(bind=engine)
    Base.metadata.create_all(bind=engine)
    with TestClient(app) as c:
        yield c
    Base.metadata.drop_all(bind=engine)
    try:
        os.unlink(_tmp_db.name)
    except OSError:
        pass


def _auth_header(token: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {token}"}


def test_health_and_no_ai_flag(client: TestClient):
    res = client.get("/health")
    assert res.status_code == 200
    body = res.json()
    assert body["status"] == "ok"
    assert body["ai_enabled"] is False


def test_url_normalization_and_deterministic_helpers():
    a = normalize_url("https://WWW.FastAPI.tiangolo.com/tutorial/security/?utm_source=x&b=2&a=1#section")
    b = normalize_url("https://fastapi.tiangolo.com/tutorial/security?a=1&b=2&fbclid=abc")
    assert a.normalized_url == b.normalized_url
    assert a.fingerprint == b.fingerprint
    assert a.domain == "fastapi.tiangolo.com"
    assert "utm_source" in a.stripped_params
    assert "fbclid" in b.stripped_params
    assert a.removed_fragment is True
    assert classify_domain_deterministic("github.com") == "Code & Git"
    assert classify_domain_deterministic("docs.python.org") == "Documentation"
    assert levenshtein_distance("postgres", "postgrez", 2) == 1
    assert jaccard_similarity(tokenize_text("react hooks state"), tokenize_text("react state reducer")) > 0.4


def test_auth_lifecycle_and_tenant_isolation(client: TestClient):
    # Register User A
    reg_a = client.post(
        "/api/v1/auth/register",
        json={"email": "alice@example.com", "password": "StrongPassword!123", "full_name": "Alice Engineer"},
    )
    assert reg_a.status_code == 201
    token_a = reg_a.json()["access_token"]
    ws_a = reg_a.json()["workspaces"][0]["id"]

    # Duplicate email rejected
    dup = client.post(
        "/api/v1/auth/register",
        json={"email": "alice@example.com", "password": "StrongPassword!123", "full_name": "Alice Dup"},
    )
    assert dup.status_code == 409

    # Register User B
    reg_b = client.post(
        "/api/v1/auth/register",
        json={"email": "bob@example.com", "password": "StrongPassword!456", "full_name": "Bob Analyst"},
    )
    assert reg_b.status_code == 201
    token_b = reg_b.json()["access_token"]

    # Bad login fails
    bad = client.post("/api/v1/auth/login", json={"email": "alice@example.com", "password": "WrongPassword"})
    assert bad.status_code == 401

    # Strict cross-tenant isolation: Bob cannot read Alice's personal workspace
    forbidden = client.get(f"/api/v1/workspaces/overview?workspace_id={ws_a}", headers=_auth_header(token_b))
    assert forbidden.status_code == 403

    # Unauthenticated request rejected
    unauth = client.get("/api/v1/resources")
    assert unauth.status_code == 401

    # Store tokens on module state via test helper
    client.app.state.alice = (token_a, ws_a)  # type: ignore[attr-defined]
    client.app.state.bob = (token_b, reg_b.json()["workspaces"][0]["id"])  # type: ignore[attr-defined]


def test_deterministic_automation_triggers_on_resource_capture(client: TestClient):
    token_a, _ = client.app.state.alice  # type: ignore[attr-defined]
    headers = _auth_header(token_a)

    rule = client.post(
        "/api/v1/automations/rules",
        headers=headers,
        json={
            "name": "Tag FastAPI docs",
            "trigger_event": "resource.created",
            "match_logic": "ALL",
            "conditions": [{"field": "domain", "operator": "contains", "value": "fastapi"}],
            "actions": [
                {"type": "add_tag", "value": "fastapi"},
                {"type": "add_to_collection", "value": "Backend Docs"},
            ],
        },
    )
    assert rule.status_code == 201
    rule_id = rule.json()["id"]

    # Dry-run trace check
    dry = client.post(
        f"/api/v1/automations/rules/{rule_id}/test",
        headers=headers,
        json={"sample_url": "https://fastapi.tiangolo.com/tutorial/", "sample_title": "FastAPI Guide"},
    )
    assert dry.status_code == 200
    assert dry.json()["matched"] is True
    assert len(dry.json()["trace"]) == 1

    # Create resource that triggers rule automatically
    created = client.post(
        "/api/v1/resources",
        headers=headers,
        json={
            "title": "FastAPI OAuth2 Tutorial",
            "url": "https://fastapi.tiangolo.com/tutorial/security/oauth2-jwt/?utm_source=test",
            "description": "Dependency injection and JWT verification guide.",
            "tags": ["security"],
        },
    )
    assert created.status_code == 201
    body = created.json()
    assert "fastapi" in body["tags"]
    assert "security" in body["tags"]
    assert any(c["name"] == "Backend Docs" for c in body["collections"])
    assert body["automation_executions"] == 1

    # Execution history recorded
    execs = client.get("/api/v1/automations/executions", headers=headers)
    assert execs.status_code == 200
    assert any(e["status"] == "matched" for e in execs.json())


def test_knowledge_vault_search_and_versioning(client: TestClient):
    token_a, _ = client.app.state.alice  # type: ignore[attr-defined]
    headers = _auth_header(token_a)

    res = client.post(
        "/api/v1/resources",
        headers=headers,
        json={
            "title": "PostgreSQL GIN Indexing Deep Dive",
            "url": "https://www.postgresql.org/docs/16/gin.html",
            "content_text": "Generalized inverted indexes optimize keyword queries deterministically.",
            "tags": ["database", "postgresql"],
        },
    )
    assert res.status_code == 201
    rid = res.json()["id"]

    # Search with exact phrase + match explanation
    search = client.get('/api/v1/resources?q="keyword queries" gin', headers=headers)
    assert search.status_code == 200
    items = search.json()["items"]
    assert len(items) == 1
    assert items[0]["id"] == rid
    assert len(items[0]["match_reasons"]) >= 1

    # Update increments version number
    upd = client.patch(
        f"/api/v1/resources/{rid}",
        headers=headers,
        json={"description": "Added benchmark notes.", "change_summary": "Benchmark addendum"},
    )
    assert upd.status_code == 200
    assert upd.json()["version_number"] == 2
    assert len(upd.json()["versions"]) == 2


def test_browser_sync_dedup_and_session_restore_diff(client: TestClient):
    token_a, _ = client.app.state.alice  # type: ignore[attr-defined]
    headers = _auth_header(token_a)

    sync = client.post(
        "/api/v1/browser/sync",
        headers=headers,
        json={
            "device_identifier": "pytest-chrome-1",
            "device_name": "Pytest Chrome",
            "replace_existing": True,
            "windows": [
                {
                    "label": "Work Window",
                    "tabs": [
                        {"title": "React Docs", "url": "https://react.dev/learn?utm_campaign=x"},
                        {"title": "React Docs Dup", "url": "https://react.dev/learn#intro"},
                        {"title": "GitHub", "url": "https://github.com/facebook/react"},
                    ],
                }
            ],
        },
    )
    assert sync.status_code == 200
    assert sync.json()["tabs_synced"] == 3

    state = client.get("/api/v1/browser/state", headers=headers)
    assert state.status_code == 200
    assert state.json()["summary"]["duplicate_tabs"] == 1
    assert len(state.json()["duplicate_groups"]) == 1

    # Save session 1 & session 2 and compare diff
    s1 = client.post("/api/v1/sessions", headers=headers, json={"name": "Morning Snapshot", "from_open_tabs": True})
    assert s1.status_code == 201
    s2 = client.post(
        "/api/v1/sessions",
        headers=headers,
        json={
            "name": "Afternoon Snapshot",
            "from_open_tabs": False,
            "windows_manifest": [{"label": "PM", "tabs": [{"title": "GitHub", "url": "https://github.com/facebook/react"}, {"title": "MDN", "url": "https://developer.mozilla.org/en-US/"}]}],
        },
    )
    assert s2.status_code == 201

    diff = client.get(f"/api/v1/sessions/compare?left_id={s1.json()['id']}&right_id={s2.json()['id']}", headers=headers)
    assert diff.status_code == 200
    assert len(diff.json()["added_in_right"]) == 1
    assert len(diff.json()["removed_from_left"]) == 1
    assert len(diff.json()["unchanged"]) == 1

    # Restore skips already-open duplicates cleanly
    restored = client.post(f"/api/v1/sessions/{s1.json()['id']}/restore", headers=headers, json={"skip_duplicates": True})
    assert restored.status_code == 200
    assert restored.json()["skipped_duplicates"] >= 2


def test_collections_research_reading_and_team_rbac(client: TestClient):
    token_a, _ = client.app.state.alice  # type: ignore[attr-defined]
    token_b, _ = client.app.state.bob  # type: ignore[attr-defined]
    ha, hb = _auth_header(token_a), _auth_header(token_b)

    # Collections create + merge
    c1 = client.post("/api/v1/collections", headers=ha, json={"name": "Src Col"}).json()
    c2 = client.post("/api/v1/collections", headers=ha, json={"name": "Dst Col"}).json()
    r = client.post("/api/v1/resources", headers=ha, json={"title": "Merge Test Item", "url": "https://example.org/merge"}).json()
    client.post(f"/api/v1/collections/{c1['id']}/items/{r['id']}", headers=ha)
    merged = client.post("/api/v1/collections/merge", headers=ha, json={"source_collection_id": c1["id"], "target_collection_id": c2["id"], "delete_source": True})
    assert merged.status_code == 200
    assert merged.json()["moved"] == 1

    # Research project + export
    proj = client.post("/api/v1/research/projects", headers=ha, json={"name": "Query Optimization", "objective": "Reduce latency"}).json()
    client.post(f"/api/v1/research/projects/{proj['id']}/sources", headers=ha, json={"resource_id": r["id"], "source_role": "evidence"})
    client.post(f"/api/v1/research/projects/{proj['id']}/notes", headers=ha, json={"title": "Finding 1", "content": "Index reduced scan by 12x."})
    exported = client.get(f"/api/v1/research/projects/{proj['id']}/export", headers=ha)
    assert exported.status_code == 200
    assert "Query Optimization" in exported.text

    # Reading studio log
    logged = client.post(f"/api/v1/reading/{r['id']}/log", headers=ha, json={"minutes_logged": 15, "progress_pct": 100, "status_after": "completed"})
    assert logged.status_code == 200
    assert logged.json()["reading_status"] == "completed"

    # Team org + invitation + RBAC enforcement
    org = client.post("/api/v1/teams/organizations", headers=ha, json={"name": "Acme Engineering"}).json()
    org_id = org["id"]
    org_ws = org["workspace_id"]
    inv = client.post("/api/v1/teams/invitations", headers=ha, json={"organization_id": org_id, "email": "bob@example.com", "role": "viewer"})
    assert inv.status_code == 201
    accept = client.post("/api/v1/teams/invitations/accept", headers=hb, json={"token": inv.json()["invite_token"]})
    assert accept.status_code == 200

    # Bob (viewer) can READ org workspace but cannot WRITE resources into it!
    read_ok = client.get(f"/api/v1/workspaces/overview?workspace_id={org_ws}", headers=hb)
    assert read_ok.status_code == 200
    write_denied = client.post(f"/api/v1/resources?workspace_id={org_ws}", headers=hb, json={"title": "Unauthorized Write"})
    assert write_denied.status_code == 403


def test_developer_api_key_and_honest_integrations(client: TestClient):
    token_a, _ = client.app.state.alice  # type: ignore[attr-defined]
    ha = _auth_header(token_a)

    # Create API key and authenticate with X-API-Key
    created = client.post("/api/v1/developer/api-keys", headers=ha, json={"name": "CI Sync Key"})
    assert created.status_code == 201
    plain_key = created.json()["plaintext_key"]
    assert plain_key.startswith("tzx_live_")

    via_key = client.get("/api/v1/resources", headers={"X-API-Key": plain_key})
    assert via_key.status_code == 200

    # Revoke API key -> rejected immediately
    client.delete(f"/api/v1/developer/api-keys/{created.json()['id']}", headers=ha)
    revoked = client.get("/api/v1/resources", headers={"X-API-Key": plain_key})
    assert revoked.status_code == 401

    # Integrations never fake connected status when unconfigured
    ints = client.get("/api/v1/integrations", headers=ha).json()
    assert all(i["status"] == "not_configured" for i in ints)
    test_unconf = client.post("/api/v1/integrations/github/test", headers=ha).json()
    assert test_unconf["ok"] is False
    assert test_unconf["status"] == "not_configured"

    # Real analytics summary works
    stats = client.get("/api/v1/analytics/summary", headers=ha)
    assert stats.status_code == 200
    assert stats.json()["totals"]["resources"] >= 3
