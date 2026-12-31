# TABZERO X — Database Schema Reference

```mermaid
erDiagram
    USERS ||--o{ WORKSPACES : owns
    USERS ||--o{ ORGANIZATION_MEMBERSHIPS : belongs_to
    ORGANIZATIONS ||--o{ ORGANIZATION_MEMBERSHIPS : has
    ORGANIZATIONS ||--o{ WORKSPACES : scopes
    ORGANIZATIONS ||--o{ TEAMS : contains
    WORKSPACES ||--o{ BROWSER_DEVICES : tracks
    WORKSPACES ||--o{ BROWSER_WINDOWS : contains
    BROWSER_WINDOWS ||--o{ BROWSER_TABS : holds
    WORKSPACES ||--o{ BROWSER_SESSIONS : snapshots
    WORKSPACES ||--o{ KNOWLEDGE_RESOURCES : stores
    WORKSPACES ||--o{ COLLECTIONS : organizes
    COLLECTIONS ||--o{ COLLECTION_ITEMS : links
    KNOWLEDGE_RESOURCES ||--o{ COLLECTION_ITEMS : listed_in
    WORKSPACES ||--o{ RESEARCH_PROJECTS : contains
    RESEARCH_PROJECTS ||--o{ RESEARCH_FOLDERS : groups
    RESEARCH_PROJECTS ||--o{ RESEARCH_SOURCES : references
    KNOWLEDGE_RESOURCES ||--o{ RESOURCE_NOTES : has
    KNOWLEDGE_RESOURCES ||--o{ ANNOTATIONS : has
    KNOWLEDGE_RESOURCES ||--o{ READING_RECORDS : tracks
    KNOWLEDGE_RESOURCES ||--o{ RESOURCE_VERSIONS : audits
    KNOWLEDGE_RESOURCES ||--o{ COMMENTS : discusses
    WORKSPACES ||--o{ AUTOMATION_RULES : defines
    AUTOMATION_RULES ||--o{ AUTOMATION_EXECUTIONS : logs
    ORGANIZATIONS ||--o{ INTEGRATION_CONNECTIONS : configures
    USERS ||--o{ API_KEYS : manages
    WORKSPACES ||--o{ WEBHOOKS : registers
    ORGANIZATIONS ||--o{ AUDIT_EVENTS : records
```

## Key Entities & Constraints

| Table | Purpose | Key Constraints / Indexes |
| --- | --- | --- |
| `users` | Accounts with salted PBKDF2-SHA256 password hash | `email` UNIQUE INDEX |
| `organizations` | Multi-tenant enterprise org containers | `slug` UNIQUE INDEX, retention days policy |
| `organization_memberships` | User-to-org role assignment (`owner`, `admin`, `member`, `viewer`) | UNIQUE(`organization_id`, `user_id`) |
| `invitations` | Pending org invites with hashed token & expiry | `token_hash` UNIQUE INDEX |
| `teams` / `team_members` | Sub-groups within organizations | UNIQUE(`team_id`, `user_id`) |
| `workspaces` | Personal (`organization_id IS NULL`) or Shared org workspace | INDEX(`owner_user_id`), INDEX(`organization_id`) |
| `browser_devices` | Registered Chrome extension instances | INDEX(`workspace_id`, `device_identifier`) |
| `browser_windows` | Synced/managed browser windows | FK `workspace_id`, `device_id` CASCADE |
| `browser_tabs` | Tabs with original URL, normalized URL, SHA-256 fingerprint, group, pin | INDEX(`workspace_id`, `url_fingerprint`), INDEX(`domain`) |
| `browser_sessions` | Saved session snapshots (JSON windows/tabs manifest + metadata) | INDEX(`workspace_id`, `category`, `created_at`) |
| `session_restorations` | Restore audit trail (restored/skipped/failed counts) | FK `session_id` CASCADE |
| `knowledge_resources` | Central repository (url, bookmark, document, note) + normalized fingerprint | INDEX(`workspace_id`, `url_fingerprint`), INDEX(`domain`), INDEX(`reading_status`) |
| `resource_versions` | Version snapshots created on content/title/notes edits | INDEX(`resource_id`, `version_number`) |
| `collections` | Hierarchical nested collections (`parent_id` self-FK), sort order, sharing | INDEX(`workspace_id`, `parent_id`, `sort_order`) |
| `collection_items` | Many-to-many ordered link between collections and resources | UNIQUE(`collection_id`, `resource_id`) |
| `tags` / `resource_tags` | Normalized workspace-scoped tags | UNIQUE(`workspace_id`, `name`) |
| `research_projects` | Project container with description, status, owner | INDEX(`workspace_id`, `status`) |
| `research_folders` | Folders inside research projects | FK `project_id` CASCADE |
| `research_sources` | Linked resources inside a research project/folder | UNIQUE(`project_id`, `resource_id`) |
| `resource_notes` | Structured notes linked to resources or research projects | INDEX(`resource_id`), INDEX(`project_id`) |
| `annotations` | Stored passages/excerpts with note & color marker | INDEX(`resource_id`) |
| `reading_records` | Manual reading timer sessions & progress records | INDEX(`resource_id`, `user_id`) |
| `shared_links` | Explicit resource/collection sharing grants & permissions | INDEX(`resource_type`, `target_id`) |
| `comments` | Collaborative threaded comments on resources/collections/projects | INDEX(`entity_type`, `entity_id`) |
| `automation_rules` | Deterministic `WHEN / IF / THEN` rule definitions | INDEX(`workspace_id`, `is_active`, `trigger_event`) |
| `automation_executions` | Immutable execution logs with match trace & timing | INDEX(`rule_id`, `executed_at`) |
| `integration_connections` | Per-workspace/org integration adapter state + encrypted secret blob | UNIQUE(`workspace_id`, `provider`) |
| `api_keys` | Developer API keys (SHA-256 hash stored, prefix shown) | `key_hash` UNIQUE INDEX |
| `webhooks` / `webhook_deliveries` | Outbound signed event webhook configs & delivery logs | INDEX(`workspace_id`, `is_active`) |
| `analytics_events` | Real application event log (never employee surveillance) | INDEX(`workspace_id`, `event_type`, `created_at`) |
| `audit_events` | Security/admin audit events with actor, action, target, metadata | INDEX(`organization_id`, `created_at`) |

## Tenant Isolation Guarantees
- Every query filters strictly by `workspace_id` belonging to a workspace the authenticated user either owns (personal) or holds an active `OrganizationMembership` for (organizational).
- Foreign keys use explicit `ondelete="CASCADE"` or `ondelete="SET NULL"` as appropriate so deletions leave zero orphan records.
