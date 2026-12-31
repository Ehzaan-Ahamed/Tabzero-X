import React, { useCallback, useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  ArrowUpRight,
  BookOpen,
  Clock,
  Database,
  FlaskConical,
  FolderTree,
  GitBranch,
  Globe,
  History,
  KeyRound,
  Layers,
  Plus,
  Terminal,
  Zap,
} from 'lucide-react';
import { apiRequest } from '../lib/api';
import { formatLocalDateTime, formatRelativeTime, previewNormalizeUrl } from '../lib/urlUtils';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { Badge, Button } from '../components/ui/Primitives';

interface OverviewData {
  counts: { open_tabs: number; resources: number; unread: number; sessions: number; projects: number };
  active_projects: { id: string; name: string; description: string; status: string; updated_at: string }[];
  recent_sessions: { id: string; name: string; category: string; window_count: number; tab_count: number; restore_count: number; updated_at: string }[];
  recent_resources: { id: string; title: string; url: string; domain: string; resource_type: string; reading_status: string; created_at: string }[];
  pinned_collections: { id: string; name: string; color: string; is_shared: boolean; item_count: number }[];
  automation_rules: { id: string; name: string; is_active: boolean; execution_count: number; trigger_event: string }[];
  recent_activity: { id: string; action: string; target_type: string; created_at: string }[];
}

const MODULE_INDEX = [
  { to: '/app/browser', title: 'Browser Core', sub: 'Normalize URLs, strip trackers & deduplicate tabs', icon: Globe, accent: '#2754A8', swatch: 'swatch-sky' },
  { to: '/app/sessions', title: 'Sessions', sub: 'Snapshot windows & compare diffs side-by-side', icon: History, accent: '#1B6B53', swatch: 'swatch-mint' },
  { to: '/app/research', title: 'Research', sub: 'Projects, source folders, passages & exports', icon: FlaskConical, accent: '#A87822', swatch: 'swatch-butter' },
  { to: '/app/vault', title: 'Knowledge Vault', sub: 'Full-text deterministic search with explanations', icon: Database, accent: '#1E4F59', swatch: 'swatch-teal' },
  { to: '/app/collections', title: 'Collections', sub: 'Nested drag-and-drop taxonomy & bookmarks', icon: FolderTree, accent: '#6E2C42', swatch: 'swatch-berry' },
  { to: '/app/reading', title: 'Reading Studio', sub: 'Distraction-free reader with timer & notes', icon: BookOpen, accent: '#B84A27', swatch: 'swatch-apricot' },
];

const stagger = {
  hidden: { opacity: 0 },
  show: { opacity: 1, transition: { staggerChildren: 0.045 } },
};

const reveal = {
  hidden: { opacity: 0, y: 12 },
  show: { opacity: 1, y: 0, transition: { duration: 0.28, ease: [0.25, 1, 0.5, 1] } },
};

export function WorkspacePage() {
  const { user, activeWorkspace } = useAuth();
  const { push } = useToast();
  const navigate = useNavigate();

  const [data, setData] = useState<OverviewData | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingSample, setLoadingSample] = useState(false);
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(id);
  }, []);

  const [quickUrl, setQuickUrl] = useState('');
  const [savingQuick, setSavingQuick] = useState(false);
  const quickPreview = quickUrl.trim() ? previewNormalizeUrl(quickUrl) : null;

  const fetchOverview = useCallback(() => {
    setLoading(true);
    apiRequest<OverviewData>('/workspaces/overview')
      .then(setData)
      .catch((err) => push(err instanceof Error ? err.message : 'Failed to load workspace', 'err'))
      .finally(() => setLoading(false));
  }, [push]);

  useEffect(() => {
    fetchOverview();
    const handler = () => fetchOverview();
    window.addEventListener('tzx:refresh', handler);
    return () => window.removeEventListener('tzx:refresh', handler);
  }, [fetchOverview]);

  async function handleQuickSave(e: React.FormEvent) {
    e.preventDefault();
    if (!quickUrl.trim()) return;
    setSavingQuick(true);
    try {
      await apiRequest('/resources', {
        method: 'POST',
        body: JSON.stringify({
          title: quickPreview?.domain && quickPreview.domain !== 'invalid' ? quickPreview.domain : quickUrl.trim(),
          url: quickUrl.trim(),
          resource_type: 'webpage',
        }),
      });
      push('Captured & normalized URL into Vault.', 'ok');
      setQuickUrl('');
      fetchOverview();
    } catch (err) {
      push(err instanceof Error ? err.message : 'Could not save URL', 'err');
    } finally {
      setSavingQuick(false);
    }
  }

  async function handleLoadSample() {
    setLoadingSample(true);
    try {
      const res = await apiRequest<{ loaded: boolean; reason?: string }>('/auth/load-sample-data', { method: 'POST' });
      if (res.loaded) {
        push('Loaded sample workspace records.', 'ok');
        fetchOverview();
      } else {
        push(res.reason || 'Workspace already has data.', 'info');
      }
    } catch (err) {
      push(err instanceof Error ? err.message : 'Could not load sample data', 'err');
    } finally {
      setLoadingSample(false);
    }
  }

  const isEmpty =
    data &&
    data.counts.resources === 0 &&
    data.counts.open_tabs === 0 &&
    data.counts.projects === 0 &&
    data.counts.sessions === 0;

  return (
    <motion.div
      variants={stagger}
      initial="hidden"
      animate="show"
      className="max-w-[1440px] mx-auto px-4 sm:px-6 py-4 space-y-5"
    >
      {/* Executive Deep Forest Pine Hero Banner */}
      <motion.section
        variants={reveal}
        className="rounded-2xl overflow-hidden grid lg:grid-cols-12 shadow-[0_14px_34px_-16px_rgba(20,30,28,0.35)]"
        style={{ backgroundColor: '#173B35', color: '#F7F4EE' }}
      >
        <div className="lg:col-span-7 p-6 sm:p-9 space-y-5">
          <div className="flex flex-wrap items-center gap-3 text-[11px] font-mono uppercase tracking-[0.14em] text-[#9CC5B8]">
            <span>{activeWorkspace?.name}</span>
            <span>·</span>
            <span>{now.toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric', year: 'numeric' })}</span>
            <span>·</span>
            <span className="text-[#F7F4EE] font-semibold tabular-nums">
              {now.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
            </span>
          </div>

          <h1 className="font-display text-3xl sm:text-[42px] font-semibold leading-[1.1] tracking-tight text-[#F7F4EE]">
            Welcome back, {user?.full_name.split(' ')[0]}.
          </h1>
          <p className="text-sm sm:text-[15px] text-[#CFE0DA] max-w-xl leading-relaxed">
            Organize live browser tabs, bind sources into structured research projects, and restore working context anytime — powered exclusively by transparent, deterministic rules.
          </p>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pt-3 border-t border-white/15">
            {[
              ['Open Tabs', data?.counts.open_tabs ?? 0, '/app/browser'],
              ['Vault Items', data?.counts.resources ?? 0, '/app/vault'],
              ['Sessions', data?.counts.sessions ?? 0, '/app/sessions'],
              ['Unread', data?.counts.unread ?? 0, '/app/reading'],
            ].map(([label, val, path]) => (
              <Link key={label as string} to={path as string} className="group block">
                <div className="text-[11px] font-mono uppercase tracking-wider text-[#9CC5B8]">{label}</div>
                <div className="font-display text-2xl font-semibold text-[#F7F4EE] tabular-nums mt-0.5 group-hover:text-[#E59E7D] transition-colors">
                  {val}
                </div>
              </Link>
            ))}
          </div>
        </div>

        {/* Right Side Panel: Warm Ivory Quick Capture */}
        <div className="lg:col-span-5 bg-[#204D45] p-6 sm:p-8 flex flex-col justify-center">
          <form onSubmit={handleQuickSave} className="space-y-3.5">
            <div className="flex items-center justify-between text-[11px] font-mono uppercase tracking-wider text-[#9CC5B8]">
              <span className="flex items-center gap-1.5">
                <Terminal className="h-3.5 w-3.5" /> Quick URL Capture
              </span>
              <span>Rule-based</span>
            </div>
            <input
              value={quickUrl}
              onChange={(e) => setQuickUrl(e.target.value)}
              placeholder="Paste any URL to clean & archive..."
              className="w-full h-11 rounded-lg bg-[#14332E] border border-white/20 px-3.5 font-mono text-xs text-[#F7F4EE] placeholder:text-[#84ABA0] focus:border-[#E59E7D] focus:outline-none"
            />
            <div className="flex items-center justify-between gap-2">
              <Button type="submit" variant="primary" size="md" disabled={savingQuick || !quickUrl.trim()}>
                <Plus className="h-4 w-4" /> Save to Vault
              </Button>
              {isEmpty && (
                <button
                  type="button"
                  onClick={handleLoadSample}
                  disabled={loadingSample}
                  className="text-xs font-medium text-[#E5C199] hover:text-[#F7F4EE] underline underline-offset-4 transition-colors"
                >
                  {loadingSample ? 'Loading...' : 'Load sample dataset'}
                </button>
              )}
            </div>

            {quickPreview && quickPreview.domain !== 'invalid' && (
              <div className="rounded-lg bg-[#14332E] border border-white/15 px-3 py-2.5 text-[11px] font-mono space-y-1 text-[#CFE0DA]">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[#9CC5B8]">Normalized URL</span>
                  <span className="text-[#E5C199]">{quickPreview.category}</span>
                </div>
                <div className="truncate text-[#F7F4EE]">{quickPreview.normalized}</div>
                {quickPreview.strippedParams.length > 0 && (
                  <div className="text-[#7ABEA5]">
                    Removed tracking: {quickPreview.strippedParams.join(', ')}
                  </div>
                )}
              </div>
            )}
          </form>
        </div>
      </motion.section>

      {/* Mineral-Tinted Module Cards with Refined Colored Top Rules */}
      <motion.section variants={reveal} className="grid sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-3.5">
        {MODULE_INDEX.map((m) => {
          const Icon = m.icon;
          return (
            <Link
              key={m.to}
              to={m.to}
              className={`group surface-card ${m.swatch} rounded-xl overflow-hidden flex flex-col justify-between transition-all duration-150 hover:-translate-y-0.5 hover:shadow-md`}
            >
              <div className="h-1 w-full" style={{ backgroundColor: m.accent }} />
              <div className="p-4 flex flex-col justify-between gap-4 flex-1">
                <div className="flex items-center justify-between">
                  <Icon className="h-4.5 w-4.5" style={{ color: m.accent }} strokeWidth={1.85} />
                  <ArrowRight className="h-3.5 w-3.5 text-ink-muted group-hover:text-ink-primary group-hover:translate-x-0.5 transition-all" />
                </div>
                <div>
                  <h3 className="font-display text-[15px] font-semibold text-ink-primary">{m.title}</h3>
                  <p className="text-[11px] text-ink-secondary mt-1 leading-relaxed">{m.sub}</p>
                </div>
              </div>
            </Link>
          );
        })}
      </motion.section>

      {/* Lower Editorial Content Grid */}
      <motion.div variants={reveal} className="grid lg:grid-cols-12 gap-5 items-start">
        <div className="lg:col-span-8 space-y-5">
          {loading && !data ? (
            <div className="surface-card rounded-xl p-10 text-center text-xs font-mono text-ink-muted">
              Loading desk overview...
            </div>
          ) : isEmpty ? (
            <div className="grid md:grid-cols-2 gap-4">
              <div className="surface-card rounded-xl p-6 space-y-4">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-mono uppercase tracking-wider text-ink-muted">Setup 01</span>
                  <KeyRound className="h-4 w-4 text-[#2754A8]" />
                </div>
                <div>
                  <h3 className="font-display text-xl font-semibold text-ink-primary">Connect Chrome Extension</h3>
                  <p className="text-xs text-ink-secondary mt-1.5 leading-relaxed">
                    Generate a hashed API key in the Developer Portal and load <code className="font-mono text-[11px] bg-recessed px-1 rounded">extension/dist</code> inside Chrome to capture live windows.
                  </p>
                </div>
                <div className="flex gap-2">
                  <Button size="sm" variant="primary" onClick={() => navigate('/app/developer')}>
                    Create API Key
                  </Button>
                  <Button size="sm" variant="secondary" onClick={() => navigate('/app/browser')}>
                    Import URLs
                  </Button>
                </div>
              </div>

              <div className="surface-card rounded-xl p-6 space-y-4">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-mono uppercase tracking-wider text-ink-muted">Setup 02</span>
                  <Layers className="h-4 w-4 text-[#1B6B53]" />
                </div>
                <div>
                  <h3 className="font-display text-xl font-semibold text-ink-primary">Explore Sample Records</h3>
                  <p className="text-xs text-ink-secondary mt-1.5 leading-relaxed">
                    Populate an explicit engineering dataset with browser tabs, normalized duplicates, saved sessions, research notes, collections, and one active rule.
                  </p>
                </div>
                <div className="flex gap-2">
                  <Button size="sm" variant="primary" onClick={handleLoadSample} disabled={loadingSample}>
                    <Zap className="h-3.5 w-3.5" /> {loadingSample ? 'Loading...' : 'Load Sample Dataset'}
                  </Button>
                  <Button size="sm" variant="secondary" onClick={() => navigate('/app/automations')}>
                    Rules Studio
                  </Button>
                </div>
              </div>
            </div>
          ) : (
            <section className="surface-card rounded-xl overflow-hidden">
              <div className="px-5 py-3.5 bg-elevated border-b border-line-subtle flex items-center justify-between">
                <h3 className="text-[11px] font-mono uppercase tracking-[0.1em] text-ink-muted">Recent Captures</h3>
                <Link to="/app/vault" className="text-xs font-medium text-cobalt hover:underline">Open Vault →</Link>
              </div>
              <div className="divide-y divide-line-subtle">
                {data?.recent_resources.map((r) => (
                  <div key={r.id} className="px-5 py-3 flex items-center justify-between gap-3 hover:bg-hoverwash/50 transition-colors">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <Link to={`/app/vault?q=${encodeURIComponent(r.title)}`} className="text-sm font-medium text-ink-primary hover:text-cobalt truncate">
                          {r.title}
                        </Link>
                        {r.url && (
                          <a href={r.url} target="_blank" rel="noreferrer" className="text-ink-muted hover:text-cobalt shrink-0" aria-label="Open URL">
                            <ArrowUpRight className="h-3.5 w-3.5" />
                          </a>
                        )}
                      </div>
                      <div className="text-[11px] font-mono text-ink-muted truncate mt-0.5 tabular-nums">
                        {r.domain} · {formatLocalDateTime(r.created_at)} ({formatRelativeTime(r.created_at)})
                      </div>
                    </div>
                    <Badge tone={r.reading_status === 'completed' ? 'ok' : r.reading_status === 'in_progress' ? 'warn' : 'muted'}>
                      {r.reading_status.replace('_', ' ')}
                    </Badge>
                  </div>
                ))}
              </div>
            </section>
          )}
        </div>

        <aside className="lg:col-span-4 space-y-4">
          <section className="surface-card rounded-xl p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-[11px] font-mono uppercase tracking-[0.1em] text-ink-muted flex items-center gap-1.5">
                <GitBranch className="h-3.5 w-3.5 text-[#1B6B53]" /> Deterministic Rules
              </h3>
              <Link to="/app/automations" className="text-xs font-medium text-cobalt hover:underline">Studio</Link>
            </div>
            {data && data.automation_rules.length > 0 ? (
              <div className="space-y-2">
                {data.automation_rules.map((r) => (
                  <div key={r.id} className="flex items-center justify-between gap-2 text-xs px-3 py-2 rounded-lg bg-recessed border border-line-subtle">
                    <span className="font-medium text-ink-primary truncate">{r.name}</span>
                    <Badge tone={r.is_active ? 'ok' : 'muted'}>{r.execution_count} runs</Badge>
                  </div>
                ))}
              </div>
            ) : (
              <div className="rounded-lg bg-recessed border border-line-subtle p-3.5 font-mono text-[11px] text-ink-secondary space-y-1">
                <div>WHEN resource.created</div>
                <div className="text-[#2754A8]">IF domain equals github.com</div>
                <div className="text-[#1B6B53]">THEN add tag &quot;code&quot;</div>
              </div>
            )}
          </section>

          <section className="surface-card rounded-xl p-5 space-y-3">
            <h3 className="text-[11px] font-mono uppercase tracking-[0.1em] text-ink-muted flex items-center gap-1.5">
              <Clock className="h-3.5 w-3.5 text-cobalt" /> Activity Ledger
            </h3>
            <div className="space-y-1.5 max-h-44 overflow-y-auto">
              {data && data.recent_activity.length > 0 ? (
                data.recent_activity.map((ev) => (
                  <div key={ev.id} className="flex items-center justify-between gap-2 text-[11px] font-mono py-1 border-b border-line-subtle last:border-0">
                    <span className="text-ink-secondary truncate">{ev.action}</span>
                    <span className="text-ink-muted shrink-0 tabular-nums" title={formatLocalDateTime(ev.created_at)}>
                      {formatRelativeTime(ev.created_at)}
                    </span>
                  </div>
                ))
              ) : (
                <p className="text-xs text-ink-muted">No recorded events yet.</p>
              )}
            </div>
          </section>
        </aside>
      </motion.div>
    </motion.div>
  );
}
