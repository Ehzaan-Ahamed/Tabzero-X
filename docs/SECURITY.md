# TABZERO X — Security, Privacy & Threat Model

## Authentication & Credentials
- Passwords hashed with salted **PBKDF2-HMAC-SHA256** (`310,000` iterations, 16-byte random salt, constant-time `hmac.compare_digest`).
- Access tokens use HS256 JWT with issuer verification (`tabzero-x`), explicit expiry, and `typ=access`.
- Developer API keys use the `tzx_live_` prefix with 32 bytes of `secrets.token_urlsafe` entropy. Only the SHA-256 hash and a short display prefix are stored; plaintext is returned once on creation.
- External integration secrets are encrypted at rest with **Fernet** (AES-128-CBC + HMAC-SHA256).

## Authorization & Multi-Tenant Isolation
- Backend dependencies (`require_workspace_access`, `require_org_role`) validate ownership or active `OrganizationMembership` on every protected endpoint.
- Role hierarchy: `viewer (1) < member (2) < admin (3) < owner (4)`.
- Personal workspaces (`organization_id IS NULL`) are accessible exclusively to `owner_user_id`.
- Invitations store only SHA-256 token hashes and expire after 7 days.

## HTTP & API Controls
- Security response headers applied globally: `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`.
- Sliding-window rate limiter active per client IP (default 240 req/min).
- Explicit CORS allowlist plus `chrome-extension://*` origin regex for extension sync.
- All database access uses SQLAlchemy parameterized queries (SQL injection protected).

## Chrome Extension Privacy
- Requests minimum required MV3 permissions (`tabs`, `tabGroups`, `storage`, `contextMenus`, `activeTab`).
- Does **not** read webpage body content automatically.
- Does **not** record browsing history silently or monitor incognito tabs by default.
- Captures occur exclusively on explicit user click or context-menu action.

## Production Checklist Before Public Deployment
1. Replace `SECRET_KEY` with a 64-character random hex secret.
2. Supply a dedicated `CREDENTIALS_ENCRYPTION_KEY` (Fernet key).
3. Terminate TLS via reverse proxy (Caddy/Nginx/ALB) and set strict `CORS_ORIGINS`.
4. Run `alembic upgrade head` against PostgreSQL 16.
5. Configure Redis-backed rate limiting for multi-worker deployments.
