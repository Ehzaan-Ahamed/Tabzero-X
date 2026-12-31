# TABZERO X — API Reference (v1)

**Base URL:** `http://localhost:8000/api/v1`  
**Interactive OpenAPI Docs:** `http://localhost:8000/docs`  
**Authentication:** `Authorization: Bearer <jwt>` OR `X-API-Key: tzx_live_<key>`  
**Workspace Scope Header (optional):** `X-Workspace-Id: <workspace_uuid>`

## Endpoints Summary

| Domain | Method & Path | Description |
| --- | --- | --- |
| Health | `GET /health` | Service health check & `ai_enabled: false` attestation |
| Auth | `POST /auth/register` | Create user & isolated personal workspace |
| Auth | `POST /auth/login` | Authenticate and receive HS256 JWT |
| Auth | `GET /auth/me`, `PATCH /auth/me` | Profile, workspaces & org memberships |
| Auth | `POST /auth/change-password` | Update salted PBKDF2-SHA256 password |
| Auth | `POST /auth/load-sample-data` | Explicit opt-in sample workspace loader |
| Workspaces | `GET /workspaces`, `POST /workspaces` | List & create personal workspaces |
| Workspaces | `GET /workspaces/overview` | Asymmetric desk overview aggregate |
| Browser | `GET /browser/state` | Filterable tabs, windows, rule groups & duplicates |
| Browser | `POST /browser/sync` | Sync extension windows/tabs with normalization |
| Browser | `POST /browser/import-urls` | Batch import newline URLs or `Title \| URL` |
| Browser | `POST /browser/auto-group` | Apply deterministic domain classification rules |
| Browser | `POST /browser/bulk-action` | Bulk close, pin, unpin, group, move, save_to_vault |
| Browser | `POST /browser/groups/rename` | Rename or merge tab groups |
| Sessions | `GET /sessions`, `POST /sessions` | List & snapshot browser windows |
| Sessions | `GET /sessions/compare` | Side-by-side normalized URL diff |
| Sessions | `POST /sessions/{id}/restore` | Restore selected URLs with duplicate guard |
| Vault | `GET /resources` | Deterministic keyword/phrase/fuzzy search with `match_reasons` |
| Vault | `POST /resources`, `PATCH /resources/{id}` | Create & versioned update |
| Vault | `POST /resources/{id}/notes`, `/annotations` | Working notes & verbatim excerpts |
| Vault | `GET /resources/export?format=json\|csv\|markdown` | Export vault |
| Collections | `GET /collections`, `POST /collections` | Nested hierarchy CRUD |
| Collections | `POST /collections/{id}/transfer` | Move or copy resource between collections |
| Collections | `POST /collections/merge` | Merge source collection into target |
| Collections | `GET /collections/{id}/export?format=json\|html` | Export JSON or Netscape HTML bookmarks |
| Research | `GET /research/projects`, `POST /research/projects` | Project CRUD |
| Research | `POST /research/projects/{id}/folders`, `/sources`, `/notes` | Organize dossier |
| Research | `GET /research/projects/{id}/export` | Markdown research dossier export |
| Reading | `GET /reading/queue`, `POST /reading/{id}/log` | Queue, progress & manual timer logging |
| Teams | `GET/POST /teams/organizations`, `/subteams` | Multi-tenant orgs & teams |
| Teams | `POST /teams/invitations`, `/invitations/accept` | Hashed token invitations |
| Teams | `PATCH /teams/organizations/{id}/members/{uid}` | Update RBAC role |
| Teams | `GET/POST /teams/comments` | Threaded resource comments |
| Automations | `GET/POST/PATCH/DELETE /automations/rules` | Deterministic `WHEN/IF/THEN` rules |
| Automations | `POST /automations/rules/{id}/test` | Dry-run trace evaluation |
| Automations | `POST /automations/rules/{id}/run-manual` | Manual batch evaluation |
| Automations | `GET /automations/executions` | Immutable execution logs |
| Integrations | `GET /integrations`, `POST /{p}/configure`, `POST /{p}/test` | Honest connector status & live tests |
| Analytics | `GET /analytics/summary` | Real event-derived workspace metrics |
| Developer | `GET /developer/overview`, `POST/DELETE /api-keys`, `/webhooks` | API keys & outbound webhooks |
| Admin | `GET /admin/audit-logs`, `PATCH /organizations/{id}/policies`, `GET /export-workspace` | Audit logs, retention & full export |

## Standard Error Codes
- `400` — Invalid request logic
- `401` — Missing, invalid, or revoked credentials
- `403` — Cross-tenant access denied or insufficient RBAC role
- `404` — Entity not found within active workspace scope
- `409` — Uniqueness conflict (e.g., duplicate email)
- `429` — Rate limit exceeded (`Retry-After` header supplied)
