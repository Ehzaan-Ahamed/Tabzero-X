import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  Check,
  Copy,
  Database,
  FolderTree,
  GitBranch,
  Globe,
  History,
  Lock,
  Layers,
  Moon,
  ShieldCheck,
  Sun,
  Terminal,
  Users,
} from 'lucide-react';
import { BrandMark } from '../components/layout/AppShell';
import { Badge, Button } from '../components/ui/Primitives';
import { useTheme } from '../contexts/ThemeContext';
import { previewNormalizeUrl } from '../lib/urlUtils';

const DEMO_TABS = [
  { id: 1, title: 'FastAPI Security & OAuth2 Docs', url: 'https://fastapi.tiangolo.com/tutorial/security/oauth2-jwt/?utm_source=slack&ref_src=chat' },
  { id: 2, title: 'FastAPI Security (Duplicate Tab)', url: 'https://fastapi.tiangolo.com/tutorial/security/oauth2-jwt/#bearer' },
  { id: 3, title: 'PostgreSQL 16 Full-Text Search', url: 'https://www.postgresql.org/docs/16/textsearch.html?fbclid=xyz123' },
  { id: 4, title: 'github.com/fastapi/fastapi — PR #11842', url: 'https://github.com/fastapi/fastapi/pull/11842' },
  { id: 5, title: 'Stack Overflow — GIN Index Performance', url: 'https://stackoverflow.com/questions/42100/gin-index-tuning' },
  { id: 6, title: 'React Docs — Scaling with Context', url: 'https://react.dev/learn/scaling-up-with-reducer-and-context' },
];

const USE_CASES = [
  {
    key: 'engineers',
    label: 'Software Engineers',
    headline: 'Keep framework docs, PRs, database specs, and incident notes bound to the service you are shipping.',
    bullets: [
      'Auto-group open tabs by deterministic domain rules (Code & Git, Documentation, Q&A, Cloud Ops)',
      'Strip utm_*, fbclid, and anchor noise to catch real duplicate tabs before saving',
      'Snapshot full multi-window debugging contexts and restore without duplicating open tabs',
    ],
    sample: 'Window "Payments v2" · 14 tabs → 3 groups · 4 duplicates removed · Saved to Collection: Billing RFCs',
  },
  {
    key: 'researchers',
    label: 'Researchers & Students',
    headline: 'Move from scattered browser citations to annotated dossiers and a calm serif reading desk.',
    bullets: [
      'Organize sources inside project folders with primary/evidence/citation roles',
      'Store verbatim passages alongside personal notes and manual reading progress',
      'Export any research project directly to Markdown with citations and excerpts intact',
    ],
    sample: 'Project "Distributed Consensus" · 22 sources · 9 annotated passages · Exported to Markdown dossier',
  },
  {
    key: 'consultants',
    label: 'Consultants & Analysts',
    headline: 'Isolate client workspaces cleanly and recall exact source context months after kickoff.',
    bullets: [
      'Switch between Personal and Organization workspaces with backend-enforced tenant isolation',
      'Search across titles, URLs, tags, notes, and passages with explainable match reasons',
      'Apply deterministic WHEN → IF → THEN capture rules per client domain',
    ],
    sample: 'Rule: IF domain IN (sec.gov, edgar.sec.gov) THEN Collection "Client Filings" + Tag "verified"',
  },
  {
    key: 'enterprise',
    label: 'Enterprise Teams',
    headline: 'Share curated knowledge collections with role-based permissions and zero AI data leakage.',
    bullets: [
      'Four-tier RBAC (Owner, Admin, Member, Viewer) enforced on every FastAPI endpoint',
      'Append-only audit events, retention policy controls, and full JSON workspace export',
      'No prompts sent to external LLMs, no embeddings, and zero employee surveillance tracking',
    ],
    sample: 'Org "Acme Platform" · 48 members · Audit log active · Zero external AI API calls',
  },
];

export function LandingPage() {
  const { theme, toggleTheme } = useTheme();
  const [deduped, setDeduped] = useState(false);
  const [grouped, setGrouped] = useState(false);
  const [activeCase, setActiveCase] = useState(USE_CASES[0].key);

  const demoRows = useMemo(() => {
    const analyzed = DEMO_TABS.map((t) => ({ ...t, meta: previewNormalizeUrl(t.url) }));
    const seen = new Set<string>();
    return analyzed
      .map((row) => {
        const isDup = seen.has(row.meta.normalized);
        seen.add(row.meta.normalized);
        return { ...row, isDup };
      })
      .filter((r) => (deduped ? !r.isDup : true));
  }, [deduped]);

  const groupedDemo = useMemo(() => {
    const map: Record<string, typeof demoRows> = {};
    for (const r of demoRows) {
      const k = grouped ? r.meta.category : 'All Open Tabs';
      map[k] = map[k] || [];
      map[k].push(r);
    }
    return Object.entries(map);
  }, [demoRows, grouped]);

  const currentCase = USE_CASES.find((u) => u.key === activeCase) || USE_CASES[0];

  return (
    <div className="min-h-screen bg-canvas text-ink-primary">
      {/* Minimal Sticky Public Header */}
      <header className="sticky top-0 z-40 bg-surface/95 backdrop-blur-md border-b border-line-subtle">
        <div className="max-w-6xl mx-auto px-5 h-14 flex items-center justify-between">
          <Link to="/" className="focus:outline-none">
            <BrandMark />
          </Link>
          <nav className="hidden md:flex items-center gap-7 text-xs font-medium text-ink-secondary">
            <a href="#workflow" className="hover:text-ink-primary transition-colors">Workflow</a>
            <a href="#use-cases" className="hover:text-ink-primary transition-colors">Use Cases</a>
            <a href="#rules" className="hover:text-ink-primary transition-colors">Deterministic Rules</a>
            <a href="#security" className="hover:text-ink-primary transition-colors">Security</a>
            <a href="#pricing" className="hover:text-ink-primary transition-colors">Plans</a>
          </nav>
          <div className="flex items-center gap-2.5">
            <button
              onClick={toggleTheme}
              aria-label="Toggle color theme"
              className="h-8 w-8 inline-flex items-center justify-center rounded-lg border border-line-subtle bg-elevated text-ink-secondary hover:text-ink-primary hover:bg-hoverwash transition-colors"
            >
              {theme === 'mineral' ? <Moon className="h-3.5 w-3.5" /> : <Sun className="h-3.5 w-3.5" />}
            </button>
            <Link to="/login">
              <Button variant="ghost" size="sm">Sign in</Button>
            </Link>
            <Link to="/register">
              <Button variant="primary" size="sm">
                Open Workspace <ArrowRight className="h-3.5 w-3.5" />
              </Button>
            </Link>
          </div>
        </div>
      </header>

      {/* Editorial Hero with Live Interactive Tab Normalization Simulator */}
      <section className="blueprint-grid border-b border-line-subtle">
        <div className="max-w-6xl mx-auto px-5 py-16 lg:py-22 grid lg:grid-cols-12 gap-10 items-start">
          <div className="lg:col-span-6 space-y-6">
            <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded border border-line-strong bg-surface text-[11px] font-mono text-ink-secondary">
              <ShieldCheck className="h-3.5 w-3.5 text-signal-ok" />
              100% Rule-Based Engineering · Zero AI / Zero LLM
            </div>
            <h1 className="font-serif text-4xl sm:text-5xl leading-[1.08] tracking-[-0.02em] text-ink-primary">
              Take control of your digital workspace.
            </h1>
            <p className="text-[15px] text-ink-secondary leading-relaxed max-w-xl">
              TABZERO X connects browser tab organization, structured research projects, full-text knowledge retrieval, and recoverable work sessions inside one deterministic enterprise platform.
            </p>
            <div className="flex flex-wrap items-center gap-3 pt-1">
              <Link to="/register">
                <Button variant="primary" size="lg">
                  Create Free Workspace <ArrowRight className="h-4 w-4" />
                </Button>
              </Link>
              <a href="#workflow">
                <Button variant="outline" size="lg">Inspect Architecture</Button>
              </a>
            </div>
            <div className="grid grid-cols-3 gap-4 pt-4 border-t border-line-subtle text-xs">
              <div>
                <div className="font-mono font-semibold text-ink-primary">Manifest V3</div>
                <div className="text-ink-muted mt-0.5">Native Chrome extension</div>
              </div>
              <div>
                <div className="font-mono font-semibold text-ink-primary">PostgreSQL 16</div>
                <div className="text-ink-muted mt-0.5">Tenant-isolated schema</div>
              </div>
              <div>
                <div className="font-mono font-semibold text-ink-primary">Explainable</div>
                <div className="text-ink-muted mt-0.5">Every match &amp; rule traced</div>
              </div>
            </div>
          </div>

          {/* Interactive Live Product Demonstration */}
          <div className="lg:col-span-6 bg-surface border border-line-strong rounded-lg shadow-sm overflow-hidden">
            <div className="px-4 py-2.5 bg-recessed border-b border-line-subtle flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-mono text-ink-primary">
                <Globe className="h-3.5 w-3.5 text-cobalt" />
                <span>Live Rule Simulator — {demoRows.length} tabs</span>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  onClick={() => setGrouped((v) => !v)}
                  className={`px-2.5 py-1 text-[11px] font-mono rounded border transition-colors ${
                    grouped ? 'bg-cobalt text-cobalt-ink font-semibold border-cobalt' : 'bg-surface text-ink-secondary border-line-strong hover:text-ink-primary'
                  }`}
                >
                  {grouped ? '✓ Grouped by Domain' : 'Apply Domain Rules'}
                </button>
                <button
                  onClick={() => setDeduped((v) => !v)}
                  className={`px-2.5 py-1 text-[11px] font-mono rounded border transition-colors ${
                    deduped ? 'bg-signal-ok text-[#04131c] font-semibold border-signal-ok' : 'bg-surface text-ink-secondary border-line-strong hover:text-ink-primary'
                  }`}
                >
                  {deduped ? '✓ Deduplicated' : 'Strip Tracking & Dedup'}
                </button>
              </div>
            </div>

            <div className="divide-y divide-line-subtle max-h-[380px] overflow-y-auto">
              {groupedDemo.map(([groupName, rows]) => (
                <div key={groupName}>
                  <div className="px-4 py-1.5 bg-canvas text-[10px] font-mono uppercase tracking-wider text-ink-muted flex justify-between border-b border-line-subtle">
                    <span>{groupName}</span>
                    <span>{rows.length}</span>
                  </div>
                  {rows.map((r) => (
                    <div key={r.id} className="px-4 py-2.5 flex items-start justify-between gap-3 hover:bg-canvas/70 transition-colors">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="text-[13px] font-medium text-ink-primary truncate">{r.title}</span>
                          {r.isDup && <Badge tone="warn">DUPLICATE</Badge>}
                        </div>
                        <div className="text-[11px] font-mono text-ink-muted truncate mt-0.5">
                          {deduped || grouped ? r.meta.normalized : r.url}
                        </div>
                        {r.meta.strippedParams.length > 0 && (
                          <div className="text-[10px] font-mono text-signal-ok mt-0.5">
                            stripped: {r.meta.strippedParams.join(', ')}
                          </div>
                        )}
                      </div>
                      <Badge tone="muted">{r.meta.domain}</Badge>
                    </div>
                  ))}
                </div>
              ))}
            </div>
            <div className="px-4 py-2 bg-canvas border-t border-line-subtle text-[11px] font-mono text-ink-muted flex items-center justify-between">
              <span>Algorithm: SHA-256 canonical URL normalization</span>
              <span className="text-ink-primary">0ms LLM latency</span>
            </div>
          </div>
        </div>
      </section>

      {/* Core Workflow Differentiator (4 connected stages, NOT repeated card grid) */}
      <section id="workflow" className="max-w-6xl mx-auto px-5 py-16 border-b border-line-subtle">
        <div className="max-w-2xl mb-10">
          <div className="text-[11px] font-mono uppercase tracking-[0.12em] text-cobalt mb-2">Beyond Bookmark Managers</div>
          <h2 className="font-serif text-3xl text-ink-primary leading-tight">
            Bookmarks store URLs. TABZERO X manages the working context around them.
          </h2>
        </div>

        <div className="grid md:grid-cols-4 border border-line-subtle bg-surface divide-y md:divide-y-0 md:divide-x divide-line-subtle">
          {[
            { num: '01', icon: Globe, title: 'Browser Core', desc: 'Capture live Chrome windows via Manifest V3, normalize tracking parameters, deduplicate URLs, and apply bulk triage safely.' },
            { num: '02', icon: Layers, title: 'Research Context', desc: 'Bind captured URLs into project folders alongside structured notes, verbatim passages, source roles, and reading state.' },
            { num: '03', icon: Database, title: 'Knowledge Vault', desc: 'Search across titles, URLs, tags, notes, and passages with deterministic ranking and explicit match-reason explanations.' },
            { num: '04', icon: History, title: 'Session Recovery', desc: 'Save named browser snapshots, compare session diffs side-by-side, and restore windows without accidental duplicate tabs.' },
          ].map((step) => {
            const Icon = step.icon;
            return (
              <div key={step.num} className="p-6 flex flex-col justify-between gap-6">
                <div>
                  <div className="flex items-center justify-between mb-4">
                    <span className="font-mono text-xs text-ink-muted">{step.num}</span>
                    <Icon className="h-4 w-4 text-cobalt" strokeWidth={1.75} />
                  </div>
                  <h3 className="text-sm font-semibold text-ink-primary mb-2">{step.title}</h3>
                  <p className="text-xs text-ink-secondary leading-relaxed">{step.desc}</p>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Interactive Use-Case Switcher */}
      <section id="use-cases" className="max-w-6xl mx-auto px-5 py-16 border-b border-line-subtle">
        <div className="flex flex-wrap items-end justify-between gap-4 mb-8">
          <div>
            <div className="text-[11px] font-mono uppercase tracking-[0.12em] text-cobalt mb-2">Role-Specific Workflows</div>
            <h2 className="font-serif text-3xl text-ink-primary">Built for high-context digital work.</h2>
          </div>
          <div className="flex flex-wrap gap-1 border border-line-subtle bg-recessed p-1 rounded-md">
            {USE_CASES.map((u) => (
              <button
                key={u.key}
                onClick={() => setActiveCase(u.key)}
                className={`px-3 py-1.5 text-xs font-medium rounded transition-colors ${
                  activeCase === u.key ? 'bg-surface text-ink-primary shadow-sm' : 'text-ink-secondary hover:text-ink-primary'
                }`}
              >
                {u.label}
              </button>
            ))}
          </div>
        </div>

        <div className="bg-surface border border-line-subtle rounded-lg p-8 grid md:grid-cols-12 gap-8 items-center">
          <div className="md:col-span-7 space-y-4">
            <h3 className="font-serif text-2xl text-ink-primary leading-snug">{currentCase.headline}</h3>
            <ul className="space-y-2.5">
              {currentCase.bullets.map((b) => (
                <li key={b} className="flex items-start gap-2.5 text-sm text-ink-secondary">
                  <Check className="h-4 w-4 text-signal-ok shrink-0 mt-0.5" />
                  <span>{b}</span>
                </li>
              ))}
            </ul>
          </div>
          <div className="md:col-span-5 bg-recessed border border-line-subtle rounded-md p-5 font-mono text-xs text-ink-primary space-y-2">
            <div className="text-[10px] uppercase tracking-wider text-ink-muted flex items-center gap-1.5">
              <Terminal className="h-3.5 w-3.5" /> Deterministic Trace
            </div>
            <p className="leading-relaxed">{currentCase.sample}</p>
          </div>
        </div>
      </section>

      {/* Deterministic Rules Highlight */}
      <section id="rules" className="bg-recessed/70 border-b border-line-subtle">
        <div className="max-w-6xl mx-auto px-5 py-16 grid lg:grid-cols-12 gap-10 items-center">
          <div className="lg:col-span-5 space-y-4">
            <div className="text-[11px] font-mono uppercase tracking-[0.12em] text-cobalt">No Black Boxes</div>
            <h2 className="font-serif text-3xl text-ink-primary leading-tight">
              Automation you can read, test, and audit line by line.
            </h2>
            <p className="text-sm text-ink-secondary leading-relaxed">
              Every rule follows explicit <code className="font-mono text-xs bg-surface px-1 py-0.5 border border-line-subtle rounded">WHEN → IF → THEN</code> logic with loop-prevention guards, a dry-run tester, and immutable execution traces.
            </p>
          </div>
          <div className="lg:col-span-7 bg-surface border border-line-strong rounded-lg p-5 font-mono text-xs space-y-3">
            <div className="flex items-center gap-2 pb-2.5 border-b border-line-subtle">
              <GitBranch className="h-4 w-4 text-cobalt" />
              <span className="font-semibold text-ink-primary">Rule: Organize Engineering Docs</span>
              <Badge tone="ok" className="ml-auto">ACTIVE</Badge>
            </div>
            <div className="grid sm:grid-cols-3 gap-3">
              <div className="bg-canvas border border-line-subtle p-3 rounded">
                <div className="text-[10px] text-ink-muted uppercase mb-1">WHEN</div>
                <div className="text-ink-primary">resource.created</div>
              </div>
              <div className="bg-canvas border border-line-subtle p-3 rounded">
                <div className="text-[10px] text-ink-muted uppercase mb-1">IF (ALL)</div>
                <div className="text-ink-primary">domain equals github.com</div>
                <div className="text-ink-primary">path contains /docs</div>
              </div>
              <div className="bg-cobalt-tint border border-cobalt/20 p-3 rounded">
                <div className="text-[10px] text-cobalt uppercase mb-1">THEN</div>
                <div className="text-cobalt">+ Collection: Docs</div>
                <div className="text-cobalt">+ Tag: reference</div>
              </div>
            </div>
            <div className="text-[11px] text-ink-muted pt-1">Loop Guard: depth limit = 1 · Rule mutations never re-trigger automation chains.</div>
          </div>
        </div>
      </section>

      {/* Security & Integration Architecture */}
      <section id="security" className="max-w-6xl mx-auto px-5 py-16 border-b border-line-subtle grid md:grid-cols-2 gap-10">
        <div className="space-y-4">
          <div className="text-[11px] font-mono uppercase tracking-[0.12em] text-cobalt">Security &amp; Privacy</div>
          <h2 className="font-serif text-3xl text-ink-primary">Enterprise isolation by construction.</h2>
          <p className="text-sm text-ink-secondary leading-relaxed">
            TABZERO X enforces authorization strictly inside the FastAPI backend. Personal resources never leak into team workspaces, and external provider credentials are Fernet-encrypted at rest.
          </p>
          <div className="grid grid-cols-2 gap-3 text-xs pt-2">
            {[
              [Lock, 'PBKDF2-SHA256 Hashing'],
              [Users, '4-Tier Backend RBAC'],
              [Copy, 'SHA-256 Hashed API Keys'],
              [FolderTree, 'Explicit Workspace Scoping'],
            ].map(([IconComp, label]) => {
              const Icon = IconComp as React.ElementType;
              return (
                <div key={label as string} className="flex items-center gap-2 border border-line-subtle bg-surface rounded px-3 py-2.5">
                  <Icon className="h-3.5 w-3.5 text-cobalt shrink-0" />
                  <span className="font-medium text-ink-primary">{label as string}</span>
                </div>
              );
            })}
          </div>
        </div>

        <div className="space-y-4">
          <div className="text-[11px] font-mono uppercase tracking-[0.12em] text-cobalt">Integration Ecosystem</div>
          <h2 className="font-serif text-3xl text-ink-primary">Honest connector states.</h2>
          <p className="text-sm text-ink-secondary leading-relaxed">
            Each connector operates independently using official REST APIs and OAuth. TABZERO X never displays a connector as active until credentials are verified against the live provider.
          </p>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs font-mono pt-2">
            {['GitHub', 'Slack', 'Notion', 'Google Drive', 'OneDrive', 'SharePoint', 'Jira', 'MS Teams'].map((name) => (
              <div key={name} className="border border-line-subtle bg-surface rounded px-3 py-2 text-center text-ink-secondary">
                {name}
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Pricing-Ready Tiers */}
      <section id="pricing" className="max-w-6xl mx-auto px-5 py-16">
        <div className="text-center max-w-xl mx-auto mb-10">
          <div className="text-[11px] font-mono uppercase tracking-[0.12em] text-cobalt mb-2">Deployment Tiers</div>
          <h2 className="font-serif text-3xl text-ink-primary">Pricing-ready architecture.</h2>
          <p className="text-sm text-ink-secondary mt-2">Self-host with Docker Compose or deploy multi-tenant enterprise workspaces.</p>
        </div>
        <div className="grid md:grid-cols-3 gap-4">
          {[
            { name: 'Individual', price: 'Self-Hosted / Free', desc: 'Personal browser intelligence, research projects, reading studio, and local session recovery.', cta: 'Start Personal', items: ['Chrome MV3 extension', 'Unlimited collections & tags', 'Deterministic rules engine', 'JSON / CSV / Markdown export'] },
            { name: 'Team', price: 'Per Seat Ready', desc: 'Shared collections, collaborative research comments, and role-based team workspaces.', cta: 'Create Team Org', featured: true, items: ['Shared org workspaces', 'Owner / Admin / Member / Viewer RBAC', 'Invitation token onboarding', 'Developer API keys & webhooks'] },
            { name: 'Enterprise', price: 'Custom Deployment', desc: 'Dedicated PostgreSQL clusters, retention policies, audit logs, and SSO integration hooks.', cta: 'Inspect Admin Docs', items: ['Full audit event history', 'Configurable data retention', 'Encrypted integration credentials', 'Zero third-party AI exposure'] },
          ].map((tier) => (
            <div
              key={tier.name}
              className={`border rounded-lg p-6 flex flex-col justify-between ${
                tier.featured ? 'bg-surface border-cobalt shadow-sm' : 'bg-surface border-line-subtle'
              }`}
            >
              <div>
                <div className="flex items-center justify-between">
                  <span className="text-sm font-semibold text-ink-primary">{tier.name}</span>
                  {tier.featured && <Badge tone="cobalt">RECOMMENDED</Badge>}
                </div>
                <div className="font-serif text-2xl text-ink-primary mt-2">{tier.price}</div>
                <p className="text-xs text-ink-secondary mt-2 leading-relaxed">{tier.desc}</p>
                <ul className="mt-5 space-y-2 text-xs text-ink-secondary">
                  {tier.items.map((it) => (
                    <li key={it} className="flex items-center gap-2">
                      <Check className="h-3.5 w-3.5 text-signal-ok shrink-0" />
                      <span>{it}</span>
                    </li>
                  ))}
                </ul>
              </div>
              <Link to="/register" className="mt-6 block">
                <Button variant={tier.featured ? 'primary' : 'outline'} className="w-full">
                  {tier.cta}
                </Button>
              </Link>
            </div>
          ))}
        </div>
      </section>

      <footer className="border-t border-line-subtle bg-recessed">
        <div className="max-w-6xl mx-auto px-5 py-8 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-ink-muted">
          <div className="flex items-center gap-3">
            <BrandMark />
            <span>· Deterministic Digital Workspace Platform</span>
          </div>
          <div className="flex items-center gap-5 font-mono">
            <Link to="/login" className="hover:text-ink-primary">Sign In</Link>
            <Link to="/register" className="hover:text-ink-primary">Register</Link>
            <span>Zero-AI Release 1.0</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
