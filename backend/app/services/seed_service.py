"""Optional explicit sample workspace loader (invoked only when user explicitly requests sample data)."""
from __future__ import annotations

from sqlalchemy.orm import Session

from app.core.url_utils import classify_domain_deterministic, normalize_url
from app.db.models import (
    Annotation,
    AutomationRule,
    BrowserSession,
    BrowserTab,
    BrowserWindow,
    Collection,
    CollectionItem,
    KnowledgeResource,
    ResearchFolder,
    ResearchProject,
    ResearchSource,
    ResourceNote,
    ResourceTag,
    Tag,
)
from app.services.audit_service import log_analytics


def load_sample_workspace_data(db: Session, workspace_id: str, user_id: str) -> dict:
    existing = db.query(KnowledgeResource).filter(KnowledgeResource.workspace_id == workspace_id).count()
    if existing > 0:
        return {"loaded": False, "reason": "Workspace already contains data."}

    # Tags
    tag_map: dict[str, Tag] = {}
    for name, color in [
        ("react", "cobalt"),
        ("fastapi", "forest"),
        ("postgresql", "slate"),
        ("architecture", "amber"),
        ("security", "vermilion"),
        ("docs", "cobalt"),
        ("reference", "slate"),
    ]:
        t = Tag(workspace_id=workspace_id, name=name, color=color)
        db.add(t)
        db.flush()
        tag_map[name] = t

    # Collections
    col_eng = Collection(
        workspace_id=workspace_id,
        owner_user_id=user_id,
        name="Engineering Reference",
        description="Core documentation for full-stack platform development.",
        color="cobalt",
        sort_order=0,
        is_pinned=True,
    )
    col_sec = Collection(
        workspace_id=workspace_id,
        owner_user_id=user_id,
        name="Security & Compliance",
        description="OWASP guidelines, auth standards, and RBAC patterns.",
        color="vermilion",
        sort_order=1,
        is_pinned=True,
    )
    db.add_all([col_eng, col_sec])
    db.flush()

    col_db = Collection(
        workspace_id=workspace_id,
        owner_user_id=user_id,
        parent_id=col_eng.id,
        name="PostgreSQL Internals",
        description="Indexing, query planning, and migration strategies.",
        color="slate",
        sort_order=0,
    )
    db.add(col_db)
    db.flush()

    # Sample Resources
    raw_resources = [
        {
            "title": "FastAPI Dependencies and Security Guide",
            "url": "https://fastapi.tiangolo.com/tutorial/security/oauth2-jwt/?utm_source=newsletter",
            "type": "webpage",
            "desc": "Official documentation on dependency injection, OAuth2 Bearer tokens, and JWT validation.",
            "content": "FastAPI provides a clean dependency injection system using Depends(). Security utilities isolate token parsing from business handlers so every endpoint declares explicit authorization contracts.",
            "tags": ["fastapi", "security", "docs"],
            "col": col_eng,
            "status": "completed",
            "progress": 100,
            "minutes": 18,
        },
        {
            "title": "PostgreSQL 16 Full-Text Search & Indexes",
            "url": "https://www.postgresql.org/docs/16/textsearch.html",
            "type": "webpage",
            "desc": "Official PostgreSQL documentation covering tsvector, GIN indexes, and deterministic ranking.",
            "content": "GIN indexes accelerate composite keyword search across large text columns without external ML systems. Queries remain completely reproducible and explainable using EXPLAIN ANALYZE.",
            "tags": ["postgresql", "docs", "architecture"],
            "col": col_db,
            "status": "in_progress",
            "progress": 60,
            "minutes": 24,
        },
        {
            "title": "React 18+ Hooks & State Architecture",
            "url": "https://react.dev/learn/scaling-up-with-reducer-and-context",
            "type": "bookmark",
            "desc": "Patterns for composing reducers and context cleanly in medium-to-large TypeScript apps.",
            "content": "Keeping context narrow prevents unnecessary re-renders across dense workspace views such as tab ledgers and split-pane research studios.",
            "tags": ["react", "architecture", "docs"],
            "col": col_eng,
            "status": "unread",
            "progress": 0,
            "minutes": 0,
        },
        {
            "title": "OWASP Password Storage Cheat Sheet",
            "url": "https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html",
            "type": "webpage",
            "desc": "Industry baseline parameters for PBKDF2-HMAC-SHA256, Argon2id, and salt handling.",
            "content": "Store salted one-way password hashes with constant-time comparison. Never log secrets, tokens, or raw API keys.",
            "tags": ["security", "reference"],
            "col": col_sec,
            "status": "completed",
            "progress": 100,
            "minutes": 12,
        },
        {
            "title": "Multi-Tenant Isolation Checklist (Internal Note)",
            "url": "",
            "type": "note",
            "desc": "Architecture checklist verifying workspace_id and organization_id enforcement.",
            "content": "Every read, update, and delete query must scope explicitly by workspace_id derived from the authenticated user's verified membership. Never trust client-supplied owner IDs.",
            "tags": ["architecture", "security"],
            "col": col_sec,
            "status": "completed",
            "progress": 100,
            "minutes": 5,
        },
    ]

    created_resources: list[KnowledgeResource] = []
    for item in raw_resources:
        norm = normalize_url(item["url"]) if item["url"] else None
        res = KnowledgeResource(
            workspace_id=workspace_id,
            owner_user_id=user_id,
            resource_type=item["type"],
            title=item["title"],
            url=item["url"],
            normalized_url=norm.normalized_url if norm else "",
            url_fingerprint=norm.fingerprint if norm else "",
            domain=norm.domain if norm else "internal-note",
            description=item["desc"],
            content_text=item["content"],
            reading_status=item["status"],
            reading_progress_pct=item["progress"],
            reading_time_minutes=item["minutes"],
            source_status="verified" if item["status"] == "completed" else "active",
            is_pinned=item["status"] == "in_progress",
        )
        db.add(res)
        db.flush()
        created_resources.append(res)
        for tn in item["tags"]:
            db.add(ResourceTag(resource_id=res.id, tag_id=tag_map[tn].id))
        db.add(CollectionItem(collection_id=item["col"].id, resource_id=res.id))
        log_analytics(db, workspace_id=workspace_id, event_type="resource_captured", domain=res.domain)

    # Sample Annotation & Note
    db.add(
        Annotation(
            workspace_id=workspace_id,
            resource_id=created_resources[1].id,
            author_user_id=user_id,
            passage_text="GIN indexes accelerate composite keyword search across large text columns without external ML systems.",
            note="Prefer deterministic GIN + token ranking before adding extra search infrastructure.",
            color="amber",
            location_label="Section 12.1",
        )
    )

    # Research Project
    proj = ResearchProject(
        workspace_id=workspace_id,
        owner_user_id=user_id,
        name="Backend Auth & Search Architecture",
        description="Reference dossier for TABZERO X v1 security model and deterministic search.",
        objective="Compare relational full-text indexing with token overlap and lock down multi-tenant RBAC rules.",
        status="active",
    )
    db.add(proj)
    db.flush()
    f_auth = ResearchFolder(project_id=proj.id, name="Authentication & RBAC", sort_order=0)
    f_search = ResearchFolder(project_id=proj.id, name="Search & Indexing", sort_order=1)
    db.add_all([f_auth, f_search])
    db.flush()
    db.add_all([
        ResearchSource(project_id=proj.id, folder_id=f_auth.id, resource_id=created_resources[0].id, source_role="primary"),
        ResearchSource(project_id=proj.id, folder_id=f_auth.id, resource_id=created_resources[3].id, source_role="evidence"),
        ResearchSource(project_id=proj.id, folder_id=f_search.id, resource_id=created_resources[1].id, source_role="primary"),
        ResourceNote(
            workspace_id=workspace_id,
            project_id=proj.id,
            resource_id=created_resources[1].id,
            author_user_id=user_id,
            title="Decision: Deterministic Search",
            content="Keep search 100% explainable: exact phrase matches first, then domain/title/tag hits, then bounded Levenshtein typo fallback.",
        ),
    ])

    # Browser Windows & Tabs (includes an intentional normalized duplicate to demonstrate detection!)
    win1 = BrowserWindow(workspace_id=workspace_id, label="Core Platform Work", is_focused=True)
    win2 = BrowserWindow(workspace_id=workspace_id, label="Security Review")
    db.add_all([win1, win2])
    db.flush()

    sample_tabs = [
        (win1, "FastAPI Security Docs", "https://fastapi.tiangolo.com/tutorial/security/oauth2-jwt/?utm_source=slack", 0, True),
        (win1, "FastAPI Security Docs (duplicate)", "https://fastapi.tiangolo.com/tutorial/security/oauth2-jwt/#notes", 1, False),
        (win1, "PostgreSQL 16 Full-Text Search", "https://www.postgresql.org/docs/16/textsearch.html", 2, False),
        (win1, "React State Scaling", "https://react.dev/learn/scaling-up-with-reducer-and-context", 3, False),
        (win2, "OWASP Password Storage", "https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html", 0, True),
        (win2, "GitHub — FastAPI Repository", "https://github.com/fastapi/fastapi", 1, False),
    ]
    for win, title, url, idx, pinned in sample_tabs:
        norm = normalize_url(url)
        db.add(
            BrowserTab(
                workspace_id=workspace_id,
                window_id=win.id,
                title=title,
                url=url,
                normalized_url=norm.normalized_url,
                url_fingerprint=norm.fingerprint,
                domain=norm.domain,
                group_name=classify_domain_deterministic(norm.domain, url),
                group_color="cobalt" if "docs" in norm.domain or "fastapi" in norm.domain else "slate",
                is_pinned=pinned,
                tab_index=idx,
                stripped_params_json=norm.stripped_params,
            )
        )

    # Saved Browser Session
    db.add(
        BrowserSession(
            workspace_id=workspace_id,
            owner_user_id=user_id,
            name="Release 1.0 API Sprint",
            description="Snapshot of documentation, PostgreSQL specs, and security checklists before standup.",
            category="Engineering",
            tags_json=["fastapi", "postgresql", "release"],
            window_count=2,
            tab_count=4,
            windows_manifest_json=[
                {
                    "label": "Core Platform Work",
                    "tabs": [
                        {"title": "FastAPI Security Docs", "url": "https://fastapi.tiangolo.com/tutorial/security/oauth2-jwt/", "domain": "fastapi.tiangolo.com", "is_pinned": True},
                        {"title": "PostgreSQL 16 Full-Text Search", "url": "https://www.postgresql.org/docs/16/textsearch.html", "domain": "postgresql.org", "is_pinned": False},
                    ],
                },
                {
                    "label": "Security Review",
                    "tabs": [
                        {"title": "OWASP Password Storage", "url": "https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html", "domain": "cheatsheetseries.owasp.org", "is_pinned": True},
                        {"title": "GitHub — FastAPI", "url": "https://github.com/fastapi/fastapi", "domain": "github.com", "is_pinned": False},
                    ],
                },
            ],
        )
    )
    log_analytics(db, workspace_id=workspace_id, event_type="session_saved")

    # Sample Deterministic Rule
    db.add(
        AutomationRule(
            workspace_id=workspace_id,
            created_by_id=user_id,
            name="Auto-tag GitHub engineering links",
            description="When saving any URL from github.com, add the 'reference' tag and file into Engineering Reference.",
            trigger_event="resource.created",
            match_logic="ALL",
            conditions_json=[{"field": "domain", "operator": "equals", "value": "github.com"}],
            actions_json=[
                {"type": "add_tag", "value": "reference"},
                {"type": "add_to_collection", "value": "Engineering Reference"},
            ],
            is_active=True,
        )
    )

    db.commit()
    return {"loaded": True, "resources": len(created_resources), "tabs": len(sample_tabs)}
