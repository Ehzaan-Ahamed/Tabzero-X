"""Independent integration adapter registry with honest connection testing.

Never reports an integration as connected until authentication and a real test succeed.
"""
from __future__ import annotations

from typing import Any, Dict, List

import httpx

INTEGRATION_CATALOG: List[Dict[str, Any]] = [
    {
        "provider": "github",
        "name": "GitHub",
        "category": "Code & Repositories",
        "auth_type": "Personal Access Token / OAuth",
        "description": "Verify repository access and prepare pull-request/doc bookmark sync via official GitHub REST API.",
        "required_fields": ["access_token"],
        "supports_live_test": True,
        "docs_url": "https://docs.github.com/en/rest",
    },
    {
        "provider": "google_drive",
        "name": "Google Drive",
        "category": "Cloud Storage",
        "auth_type": "OAuth 2.0",
        "description": "Link cloud documents and export research dossiers directly to Drive folders.",
        "required_fields": ["client_id", "client_secret"],
        "supports_live_test": False,
        "docs_url": "https://developers.google.com/drive/api",
    },
    {
        "provider": "microsoft_onedrive",
        "name": "Microsoft OneDrive",
        "category": "Cloud Storage",
        "auth_type": "Microsoft Graph OAuth 2.0",
        "description": "Reference OneDrive files inside TABZERO X research workspaces.",
        "required_fields": ["tenant_id", "client_id"],
        "supports_live_test": False,
        "docs_url": "https://learn.microsoft.com/en-us/graph/onedrive-concept-overview",
    },
    {
        "provider": "sharepoint",
        "name": "SharePoint",
        "category": "Enterprise Content",
        "auth_type": "Microsoft Graph OAuth 2.0",
        "description": "Index SharePoint document library URLs with enterprise RBAC metadata.",
        "required_fields": ["site_url", "tenant_id", "client_id"],
        "supports_live_test": False,
        "docs_url": "https://learn.microsoft.com/en-us/sharepoint/dev/",
    },
    {
        "provider": "slack",
        "name": "Slack",
        "category": "Team Communication",
        "auth_type": "Bot Token / OAuth 2.0",
        "description": "Verify Slack bot token via auth.test and post shared collection updates to channels.",
        "required_fields": ["bot_token"],
        "supports_live_test": True,
        "docs_url": "https://api.slack.com/methods/auth.test",
    },
    {
        "provider": "notion",
        "name": "Notion",
        "category": "Knowledge Bases",
        "auth_type": "Internal Integration Token",
        "description": "Validate Notion API token via users/me and export structured research notes.",
        "required_fields": ["integration_token"],
        "supports_live_test": True,
        "docs_url": "https://developers.notion.com/reference/get-self",
    },
    {
        "provider": "jira",
        "name": "Jira",
        "category": "Issue Tracking",
        "auth_type": "API Token (Basic Auth)",
        "description": "Associate browser research sessions and documentation collections with Jira projects.",
        "required_fields": ["base_url", "email", "api_token"],
        "supports_live_test": False,
        "docs_url": "https://developer.atlassian.com/cloud/jira/platform/rest/v3/",
    },
    {
        "provider": "microsoft_teams",
        "name": "Microsoft Teams",
        "category": "Team Communication",
        "auth_type": "Incoming Webhook / Graph OAuth",
        "description": "Share curated collection digests into designated Teams channels.",
        "required_fields": ["webhook_url"],
        "supports_live_test": False,
        "docs_url": "https://learn.microsoft.com/en-us/microsoftteams/platform/",
    },
]

CATALOG_MAP = {item["provider"]: item for item in INTEGRATION_CATALOG}


def test_integration_connection(provider: str, credentials: Dict[str, str], config: Dict[str, Any]) -> Dict[str, Any]:
    """Perform an honest verification check. Never fakes success."""
    spec = CATALOG_MAP.get(provider)
    if not spec:
        return {"ok": False, "status": "error", "message": f"Unknown provider '{provider}'."}

    missing = [f for f in spec["required_fields"] if not str(credentials.get(f) or config.get(f) or "").strip()]
    if missing:
        return {
            "ok": False,
            "status": "not_configured",
            "message": f"Missing required credential field(s): {', '.join(missing)}.",
        }

    if not spec["supports_live_test"]:
        return {
            "ok": False,
            "status": "configured",
            "message": (
                f"Credentials stored encrypted for {spec['name']}. "
                "Interactive OAuth callback handshake is required before marking this connection active."
            ),
        }

    try:
        with httpx.Client(timeout=8.0) as client:
            if provider == "github":
                token = credentials["access_token"].strip()
                resp = client.get(
                    "https://api.github.com/user",
                    headers={"Authorization": f"Bearer {token}", "Accept": "application/vnd.github+json"},
                )
                if resp.status_code == 200:
                    login = resp.json().get("login", "unknown")
                    return {"ok": True, "status": "connected", "message": f"Verified GitHub account @{login}."}
                return {"ok": False, "status": "error", "message": f"GitHub API returned HTTP {resp.status_code}."}

            if provider == "slack":
                token = credentials["bot_token"].strip()
                resp = client.post(
                    "https://slack.com/api/auth.test",
                    headers={"Authorization": f"Bearer {token}"},
                )
                data = resp.json() if resp.status_code == 200 else {}
                if data.get("ok"):
                    return {"ok": True, "status": "connected", "message": f"Verified Slack workspace {data.get('team', '')}."}
                return {"ok": False, "status": "error", "message": f"Slack auth.test failed: {data.get('error', resp.status_code)}."}

            if provider == "notion":
                token = credentials["integration_token"].strip()
                resp = client.get(
                    "https://api.notion.com/v1/users/me",
                    headers={"Authorization": f"Bearer {token}", "Notion-Version": "2022-06-28"},
                )
                if resp.status_code == 200:
                    name = resp.json().get("name", "Notion Integration")
                    return {"ok": True, "status": "connected", "message": f"Verified Notion integration '{name}'."}
                return {"ok": False, "status": "error", "message": f"Notion API returned HTTP {resp.status_code}."}
    except httpx.HTTPError as exc:
        return {
            "ok": False,
            "status": "error",
            "message": f"Network verification failed: {exc.__class__.__name__}. Credentials saved encrypted.",
        }

    return {"ok": False, "status": "error", "message": "Verification handler unavailable."}
