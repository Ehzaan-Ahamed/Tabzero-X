from __future__ import annotations

from collections import Counter, defaultdict
from datetime import timedelta
from typing import Any, Dict

from fastapi import APIRouter, Depends
from sqlalchemy import desc
from sqlalchemy.orm import Session

from app.core.deps import get_active_workspace
from app.core.security import utcnow
from app.db.models import (
    AnalyticsEvent,
    AuditEvent,
    BrowserSession,
    BrowserTab,
    Collection,
    CollectionItem,
    KnowledgeResource,
    ResearchProject,
    Workspace,
)
from app.db.session import get_db

router = APIRouter(prefix="/analytics", tags=["Productivity Analytics"])


@router.get("/summary")
def analytics_summary(
    workspace: Workspace = Depends(get_active_workspace),
    db: Session = Depends(get_db),
) -> Dict[str, Any]:
    """Compute honest, real workspace metrics directly from persisted database rows and events."""
    ws_id = workspace.id

    resources = db.query(KnowledgeResource).filter(KnowledgeResource.workspace_id == ws_id, KnowledgeResource.is_archived.is_(False)).all()
    tabs = db.query(BrowserTab).filter(BrowserTab.workspace_id == ws_id, BrowserTab.status != "closed").all()
    sessions = db.query(BrowserSession).filter(BrowserSession.workspace_id == ws_id).all()
    projects = db.query(ResearchProject).filter(ResearchProject.workspace_id == ws_id).all()
    colls = db.query(Collection).filter(Collection.workspace_id == ws_id).all()
    events = (
        db.query(AnalyticsEvent)
        .filter(AnalyticsEvent.workspace_id == ws_id)
        .order_by(desc(AnalyticsEvent.created_at))
        .limit(500)
        .all()
    )

    # Reading completion breakdown
    reading_breakdown = {
        "unread": sum(1 for r in resources if r.reading_status == "unread"),
        "in_progress": sum(1 for r in resources if r.reading_status == "in_progress"),
        "completed": sum(1 for r in resources if r.reading_status == "completed"),
    }

    # Frequently saved domains
    domain_counts = Counter(r.domain for r in resources if r.domain and r.domain != "internal-note")
    top_domains = [{"domain": d, "count": c} for d, c in domain_counts.most_common(10)]

    # Duplicate stats (tabs + resources)
    tab_fp = Counter(t.url_fingerprint for t in tabs)
    res_fp = Counter(r.url_fingerprint for r in resources if r.url_fingerprint)
    tab_dups = sum(c - 1 for c in tab_fp.values() if c > 1)
    res_dups = sum(c - 1 for c in res_fp.values() if c > 1)

    # Collection usage
    coll_usage = []
    for c in colls:
        cnt = db.query(CollectionItem).filter(CollectionItem.collection_id == c.id).count()
        coll_usage.append({"name": c.name, "count": cnt})
    coll_usage.sort(key=lambda x: -x["count"])

    # Capture trend over last 14 days based on real created_at dates
    today = utcnow().date()
    day_buckets: Dict[str, int] = {(today - timedelta(days=i)).isoformat(): 0 for i in range(13, -1, -1)}
    for r in resources:
        dk = r.created_at.date().isoformat()
        if dk in day_buckets:
            day_buckets[dk] += 1
    capture_trend = [{"date": d, "count": c} for d, c in day_buckets.items()]

    # Event counts by type
    ev_counts = defaultdict(int)
    for ev in events:
        ev_counts[ev.event_type] += 1

    recent_audit = (
        db.query(AuditEvent)
        .filter(AuditEvent.workspace_id == ws_id)
        .order_by(desc(AuditEvent.created_at))
        .limit(12)
        .all()
    )

    return {
        "privacy_notice": "All metrics are computed strictly from your own workspace records. Zero employee surveillance, zero third-party telemetry.",
        "totals": {
            "resources": len(resources),
            "open_tabs": len(tabs),
            "saved_sessions": len(sessions),
            "research_projects": len(projects),
            "collections": len(colls),
            "reading_minutes": sum(r.reading_time_minutes for r in resources),
            "duplicate_tabs": tab_dups,
            "duplicate_resources": res_dups,
            "total_session_restores": sum(s.restore_count for s in sessions),
        },
        "reading_breakdown": reading_breakdown,
        "top_domains": top_domains,
        "collection_usage": coll_usage[:10],
        "capture_trend": capture_trend,
        "event_counts": dict(ev_counts),
        "recent_activity": [
            {"id": a.id, "action": a.action, "created_at": a.created_at.isoformat()}
            for a in recent_audit
        ],
    }
