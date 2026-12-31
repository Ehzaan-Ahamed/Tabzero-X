# TABZERO X — System Architecture

## 1. High-Level Topology

```mermaid
flowchart LR
    EXT["Chrome Extension (MV3, TS)"] -->|HTTPS + JWT / API Key| API["FastAPI Backend (Python 3.12)"]
    WEB["React + TS + Vite SPA"] -->|HTTPS + JWT / Cookie| API
    EXT_USER["Developer / Webhook Consumer"] -->|X-API-Key| API
    API --> SVC["Domain Services Layer"]
    SVC --> URL["Deterministic URL & Dedup Engine"]
    SVC --> SEARCH["Keyword & Token Search Engine"]
    SVC --> AUTO["WHEN/IF/THEN Rule Engine"]
    SVC --> INT["Integration Adapters (GitHub, etc.)"]
    API --> DB[("PostgreSQL 16 (SQLite dev fallback)")]
    API --> REDIS[("Redis 7 (Optional rate-limit/cache)")]
```

## 2. Architectural Principles

- **Modular Monolith First**: Clear internal domain boundaries (`core`, `db`, `schemas`, `services`, `api/v1`) without premature microservice overhead.
- **Strict Zero-AI Guarantee**: Every search rank, duplicate match, URL normalization, grouping rule, and automation trigger is implemented with explicit, inspectable algorithms (regex, string normalization, set token overlap, Levenshtein distance, SQL filtering).
- **Multi-Tenant Security by Construction**: Every resource, collection, session, research project, automation rule, and audit log carries `owner_user_id`, `workspace_id`, and optional `organization_id`. Backend dependencies enforce ownership/membership checks on **every** endpoint — never relying on frontend visibility.
- **Honest Failure & Integration Boundaries**: External integrations are isolated adapters returning exact verification statuses (`not_configured`, `connected`, `error`). No fake connected states.
- **Dual-Database Testing Strategy**: Production and Docker Compose run **PostgreSQL 16**. SQLAlchemy models use portable column types with JSON metadata so automated unit/integration tests can run fast on isolated SQLite files when PostgreSQL is unavailable locally, while Alembic migrations target PostgreSQL cleanly.

## 3. Core Deterministic Engines

### 3.1 URL Normalization & Duplicate Detection (`backend/app/core/url_utils.py`)
1. Lowercase scheme and hostname; strip default ports (`:80`, `:443`).
2. Remove `www.` prefix optionally for canonical comparison while keeping original URL intact.
3. Remove URL fragments (`#section`) unless path is hash-routed (`#!/`).
4. Strip known tracking query parameters (`utm_*`, `fbclid`, `gclid`, `mc_cid`, `mc_eid`, `ref_src`, `igshid`, `msclkid`, `yclid`, `_hsenc`, `_hsmi`).
5. Sort remaining query parameters alphabetically.
6. Remove trailing slash on non-root paths.
7. Compute SHA-256 `url_fingerprint` of the normalized URL for O(1) indexed exact-duplicate lookup.
8. Compute domain extraction & token Jaccard similarity for near-duplicate suggestions (transparent percentage reported to the user).

### 3.2 Search & Organization Engine (`backend/app/services/search_service.py`)
- Multi-field deterministic matching across `title`, `url`, `domain`, `description`, `notes`, `tags`, and `passages`.
- Tokenizes query into lowercase alphanumeric terms, strips punctuation, supports exact phrase quotes (`"connection pool"`).
- Weighted deterministic scoring:
  - Exact phrase in title: `+10`
  - Exact URL/domain match: `+8`
  - Term in title: `+5`
  - Term in tags: `+4`
  - Term in notes/passages: `+3`
  - Term in URL/description: `+2`
  - Typo-tolerance via bounded Levenshtein distance (`<= 1` for length >= 4, `<= 2` for length >= 7): `+1`
- Returns explicit `match_reasons: string[]` so users always know **why** a resource matched.

### 3.3 Deterministic Automation Engine (`backend/app/services/automation_engine.py`)
- Event-driven `WHEN → IF → THEN` execution triggered on explicit events (`resource.created`, `resource.updated`, `tab.captured`, `session.saved`).
- Supports `AND` / `OR` condition logic over deterministic operators: `equals`, `not_equals`, `contains`, `not_contains`, `starts_with`, `ends_with`, `matches_regex` (safe bounded check), `domain_in`.
- Actions: `add_to_collection`, `add_tag`, `set_reading_status`, `set_resource_type`, `archive_resource`.
- **Loop Prevention**: Every execution passes a `depth` counter and `triggered_rule_ids` set; automation-applied mutations never re-dispatch automation triggers (`max_depth = 1`).
- Every execution writes an immutable `AutomationExecution` row with status, input summary, matched condition trace, applied actions, error detail, and duration in milliseconds.

## 4. Extension Synchronization Protocol
- Manifest V3 service worker authenticates with JWT access token stored in `chrome.storage.local` (never exposed to page content scripts).
- Minimum required permissions: `tabs`, `tabGroups`, `storage`, `contextMenus`, `activeTab`, `alarms`. Optional/explicit host permission only for the configured TABZERO X API base URL.
- Captures current tab, selected tabs, or full window metadata (title, URL, pinned state, group, favicon, window index) strictly on explicit user action or opt-in sync toggle.
- Never reads page body content automatically, never monitors incognito tabs unless the user explicitly enables it in Chrome settings, and never collects browsing history silently.
