import React, { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  Archive,
  Database,
  Download,
  ExternalLink,
  History,
  LayoutGrid,
  List,
  MessageSquare,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { apiRequest, downloadWithAuth } from '../lib/api';
import { formatRelativeTime } from '../lib/urlUtils';
import { KnowledgeResourceItem } from '../types';
import { useToast } from '../contexts/ToastContext';
import { Badge, Button, ConfirmDialog, EmptyState, Input, Select, Textarea } from '../components/ui/Primitives';

interface VaultResponse {
  total: number;
  query_meta: { phrases: string[]; tokens: string[]; engine: string };
  facets: { tags: string[]; domains: string[] };
  items: KnowledgeResourceItem[];
}

interface ResourceDetail extends KnowledgeResourceItem {
  notes: { id: string; title: string; content: string; updated_at: string }[];
  annotations: { id: string; passage_text: string; note: string; color: string; location_label: string; created_at: string }[];
  versions: { id: string; version_number: number; title: string; change_summary: string; created_at: string }[];
}

export function VaultPage() {
  const { push } = useToast();
  const [params, setParams] = useSearchParams();
  const [q, setQ] = useState(params.get('q') || '');
  const [resourceType, setResourceType] = useState('');
  const [readingStatus, setReadingStatus] = useState('');
  const [tag, setTag] = useState('');
  const [domain, setDomain] = useState('');
  const [duplicatesOnly, setDuplicatesOnly] = useState(false);
  const [includeArchived, setIncludeArchived] = useState(false);
  const [viewMode, setViewMode] = useState<'ledger' | 'grid'>('ledger');

  const [data, setData] = useState<VaultResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [detail, setDetail] = useState<ResourceDetail | null>(null);
  const [noteBody, setNoteBody] = useState('');
  const [passageText, setPassageText] = useState('');
  const [passageNote, setPassageNote] = useState('');
  const [deleteId, setDeleteId] = useState<string | null>(null);

  const loadVault = useCallback(() => {
    setLoading(true);
    const sp = new URLSearchParams();
    if (q.trim()) sp.set('q', q.trim());
    if (resourceType) sp.set('resource_type', resourceType);
    if (readingStatus) sp.set('reading_status', readingStatus);
    if (tag) sp.set('tag', tag);
    if (domain) sp.set('domain', domain);
    if (duplicatesOnly) sp.set('duplicates_only', 'true');
    if (includeArchived) sp.set('include_archived', 'true');

    apiRequest<VaultResponse>(`/resources?${sp.toString()}`)
      .then(setData)
      .catch((err) => push(err instanceof Error ? err.message : 'Search failed', 'err'))
      .finally(() => setLoading(false));
  }, [q, resourceType, readingStatus, tag, domain, duplicatesOnly, includeArchived, push]);

  useEffect(() => {
    const id = window.setTimeout(loadVault, 160);
    return () => window.clearTimeout(id);
  }, [loadVault]);

  useEffect(() => {
    const h = () => loadVault();
    window.addEventListener('tzx:refresh', h);
    return () => window.removeEventListener('tzx:refresh', h);
  }, [loadVault]);

  async function openDetail(id: string) {
    try {
      const d = await apiRequest<ResourceDetail>(`/resources/${id}`);
      setDetail(d);
    } catch (err) {
      push(err instanceof Error ? err.message : 'Failed to load resource', 'err');
    }
  }

  async function addNote(e: React.FormEvent) {
    e.preventDefault();
    if (!detail || !noteBody.trim()) return;
    await apiRequest(`/resources/${detail.id}/notes`, {
      method: 'POST',
      body: JSON.stringify({ content: noteBody.trim() }),
    });
    setNoteBody('');
    push('Note saved.', 'ok');
    openDetail(detail.id);
  }

  async function addAnnotation(e: React.FormEvent) {
    e.preventDefault();
    if (!detail || !passageText.trim()) return;
    await apiRequest(`/resources/${detail.id}/annotations`, {
      method: 'POST',
      body: JSON.stringify({ passage_text: passageText.trim(), note: passageNote.trim() }),
    });
    setPassageText('');
    setPassageNote('');
    push('Passage excerpt recorded.', 'ok');
    openDetail(detail.id);
  }

  async function toggleArchive(r: KnowledgeResourceItem) {
    await apiRequest(`/resources/${r.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ is_archived: !r.is_archived }),
    });
    push(r.is_archived ? 'Resource restored.' : 'Resource archived.', 'ok');
    setDetail(null);
    loadVault();
  }

  async function confirmDelete() {
    if (!deleteId) return;
    await apiRequest(`/resources/${deleteId}`, { method: 'DELETE' });
    push('Resource deleted.', 'ok');
    setDeleteId(null);
    setDetail(null);
    loadVault();
  }

  return (
    <div className="max-w-7xl mx-auto px-4 lg:px-8 py-6 space-y-5">
      {/* Prominent Command-Style Search Header */}
      <div className="bg-surface border border-line-strong rounded-lg p-4 shadow-sm space-y-3">
        <div className="flex items-center gap-3">
          <Search className="h-5 w-5 text-cobalt shrink-0" />
          <input
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              if (e.target.value) setParams({ q: e.target.value });
              else setParams({});
            }}
            placeholder='Search titles, URLs, tags, notes, or "exact phrase"...'
            className="w-full text-base bg-transparent text-ink-primary placeholder:text-ink-muted focus:outline-none"
          />
          {q && (
            <button onClick={() => setQ('')} className="text-ink-muted hover:text-ink-primary" aria-label="Clear search">
              <X className="h-4 w-4" />
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-2.5 border-t border-line-subtle">
          <div className="flex flex-wrap items-center gap-2">
            <Select value={resourceType} onChange={(e) => setResourceType(e.target.value)} className="h-8 text-xs">
              <option value="">All types</option>
              <option value="webpage">Webpage</option>
              <option value="bookmark">Bookmark</option>
              <option value="document">Document</option>
              <option value="note">Note</option>
            </Select>
            <Select value={readingStatus} onChange={(e) => setReadingStatus(e.target.value)} className="h-8 text-xs">
              <option value="">Any reading status</option>
              <option value="unread">Unread</option>
              <option value="in_progress">In progress</option>
              <option value="completed">Completed</option>
            </Select>
            <Select value={tag} onChange={(e) => setTag(e.target.value)} className="h-8 text-xs">
              <option value="">All tags</option>
              {data?.facets.tags.map((t) => (
                <option key={t} value={t}>#{t}</option>
              ))}
            </Select>
            <Select value={domain} onChange={(e) => setDomain(e.target.value)} className="h-8 text-xs">
              <option value="">All domains</option>
              {data?.facets.domains.map((d) => (
                <option key={d} value={d}>{d}</option>
              ))}
            </Select>
            <label className="inline-flex items-center gap-1.5 text-xs text-ink-secondary cursor-pointer px-1">
              <input type="checkbox" checked={duplicatesOnly} onChange={(e) => setDuplicatesOnly(e.target.checked)} />
              Duplicates
            </label>
            <label className="inline-flex items-center gap-1.5 text-xs text-ink-secondary cursor-pointer px-1">
              <input type="checkbox" checked={includeArchived} onChange={(e) => setIncludeArchived(e.target.checked)} />
              Archived
            </label>
          </div>

          <div className="flex items-center gap-1.5">
            <div className="flex border border-line-subtle rounded overflow-hidden">
              <button onClick={() => setViewMode('ledger')} aria-label="Ledger view" className={`p-1.5 ${viewMode === 'ledger' ? 'bg-recessed text-ink-primary' : 'text-ink-muted hover:text-ink-primary'}`}>
                <List className="h-3.5 w-3.5" />
              </button>
              <button onClick={() => setViewMode('grid')} aria-label="Grid view" className={`p-1.5 ${viewMode === 'grid' ? 'bg-recessed text-ink-primary' : 'text-ink-muted hover:text-ink-primary'}`}>
                <LayoutGrid className="h-3.5 w-3.5" />
              </button>
            </div>
            <Button size="xs" variant="secondary" onClick={() => downloadWithAuth('/resources/export?format=json', 'tabzero-vault.json')}>
              <Download className="h-3 w-3" /> JSON
            </Button>
            <Button size="xs" variant="secondary" onClick={() => downloadWithAuth('/resources/export?format=csv', 'tabzero-vault.csv')}>
              CSV
            </Button>
            <Button size="xs" variant="secondary" onClick={() => downloadWithAuth('/resources/export?format=markdown', 'tabzero-vault.md')}>
              MD
            </Button>
          </div>
        </div>

        <div className="flex items-center justify-between text-[11px] font-mono text-ink-muted">
          <span>{data?.total ?? 0} result(s) · Engine: deterministic_keyword_token_v1</span>
          {q.trim() && <span>Explains every match reason below</span>}
        </div>
      </div>

      {/* Results Area */}
      {loading && !data ? (
        <div className="py-12 text-center text-xs font-mono text-ink-muted">Searching knowledge vault...</div>
      ) : data && data.items.length === 0 ? (
        <EmptyState
          icon={<Database className="h-5 w-5" />}
          title="No matching resources found"
          description="Try broadening your search terms, clearing filters, or capturing a new resource with the Capture button."
        />
      ) : viewMode === 'ledger' ? (
        <div className="bg-surface border border-line-subtle rounded-md divide-y divide-line-subtle">
          {data?.items.map((item) => (
            <div
              key={item.id}
              onClick={() => openDetail(item.id)}
              className="px-4 py-3 hover:bg-canvas cursor-pointer flex flex-col sm:flex-row sm:items-center justify-between gap-2"
            >
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm font-medium text-ink-primary">{item.title}</span>
                  <Badge tone="muted">{item.resource_type}</Badge>
                  {item.is_duplicate && <Badge tone="warn">DUPLICATE</Badge>}
                  {item.is_archived && <Badge tone="err">ARCHIVED</Badge>}
                  {item.search_score != null && (
                    <Badge tone="cobalt">score {item.search_score}</Badge>
                  )}
                </div>
                <div className="text-[11px] font-mono text-ink-muted truncate">
                  {item.domain} {item.normalized_url ? `· ${item.normalized_url}` : ''}
                </div>
                {item.match_reasons && item.match_reasons.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 pt-0.5">
                    {item.match_reasons.map((mr) => (
                      <span key={mr} className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-cobalt-tint text-cobalt">
                        {mr}
                      </span>
                    ))}
                  </div>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                {item.tags.slice(0, 3).map((t) => (
                  <span key={t} className="text-[10px] font-mono px-1.5 py-0.5 rounded border border-line-subtle bg-recessed text-ink-secondary">
                    #{t}
                  </span>
                ))}
                <Badge tone={item.reading_status === 'completed' ? 'ok' : item.reading_status === 'in_progress' ? 'warn' : 'muted'}>
                  {item.reading_status.replace('_', ' ')}
                </Badge>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {data?.items.map((item) => (
            <div
              key={item.id}
              onClick={() => openDetail(item.id)}
              className="bg-surface border border-line-subtle hover:border-line-strong rounded-md p-4 cursor-pointer flex flex-col justify-between gap-3"
            >
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <Badge tone="muted">{item.resource_type}</Badge>
                  <span className="text-[11px] font-mono text-ink-muted">{item.domain}</span>
                </div>
                <h3 className="text-sm font-semibold text-ink-primary line-clamp-2">{item.title}</h3>
                {item.description && <p className="text-xs text-ink-secondary line-clamp-2">{item.description}</p>}
              </div>
              <div className="flex flex-wrap gap-1">
                {item.tags.slice(0, 4).map((t) => (
                  <span key={t} className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-recessed text-ink-secondary">
                    #{t}
                  </span>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Slide-over Resource Detail Drawer */}
      {detail && (
        <div className="fixed inset-0 z-50 flex justify-end bg-black/60 backdrop-blur-sm" onClick={() => setDetail(null)}>
          <div
            className="w-full max-w-xl bg-surface border-l border-line-strong h-full overflow-y-auto shadow-2xl p-6 space-y-5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 border-b border-line-subtle pb-4">
              <div>
                <div className="flex items-center gap-2 mb-1">
                  <Badge tone="cobalt">{detail.resource_type}</Badge>
                  <Badge tone="muted">v{detail.version_number}</Badge>
                </div>
                <h2 className="font-serif text-2xl text-ink-primary leading-snug">{detail.title}</h2>
                {detail.url && (
                  <a href={detail.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-xs font-mono text-cobalt hover:underline mt-1 break-all">
                    {detail.normalized_url || detail.url} <ExternalLink className="h-3 w-3 shrink-0" />
                  </a>
                )}
              </div>
              <button onClick={() => setDetail(null)} className="p-1 rounded hover:bg-hoverwash text-ink-muted" aria-label="Close detail">
                <X className="h-4 w-4" />
              </button>
            </div>

            {detail.description && <p className="text-sm text-ink-secondary leading-relaxed">{detail.description}</p>}
            {detail.content_text && (
              <div className="bg-canvas border border-line-subtle rounded p-3.5 text-sm text-ink-primary leading-relaxed whitespace-pre-wrap">
                {detail.content_text}
              </div>
            )}

            <div className="flex flex-wrap gap-2">
              <Button size="xs" variant="secondary" onClick={() => toggleArchive(detail)}>
                <Archive className="h-3 w-3" /> {detail.is_archived ? 'Restore' : 'Archive'}
              </Button>
              <Button size="xs" variant="danger" onClick={() => setDeleteId(detail.id)}>
                <Trash2 className="h-3 w-3" /> Delete
              </Button>
            </div>

            {/* Notes Section */}
            <section className="space-y-2.5 pt-3 border-t border-line-subtle">
              <h3 className="text-xs font-mono uppercase tracking-wider text-ink-muted flex items-center gap-1.5">
                <MessageSquare className="h-3.5 w-3.5" /> Notes ({detail.notes.length})
              </h3>
              <form onSubmit={addNote} className="flex flex-col gap-2">
                <Textarea rows={2} placeholder="Add a working note..." value={noteBody} onChange={(e) => setNoteBody(e.target.value)} />
                <div className="flex justify-end">
                  <Button type="submit" size="xs" variant="primary"><Plus className="h-3 w-3" /> Add Note</Button>
                </div>
              </form>
              <div className="space-y-2">
                {detail.notes.map((n) => (
                  <div key={n.id} className="bg-canvas border border-line-subtle rounded p-3 text-xs space-y-1">
                    <p className="text-ink-primary whitespace-pre-wrap">{n.content}</p>
                    <div className="text-[10px] font-mono text-ink-muted">{formatRelativeTime(n.updated_at)}</div>
                  </div>
                ))}
              </div>
            </section>

            {/* Annotations / Excerpts */}
            <section className="space-y-2.5 pt-3 border-t border-line-subtle">
              <h3 className="text-xs font-mono uppercase tracking-wider text-ink-muted">Saved Passages ({detail.annotations.length})</h3>
              <form onSubmit={addAnnotation} className="space-y-2">
                <Textarea rows={2} placeholder="Paste an important passage..." value={passageText} onChange={(e) => setPassageText(e.target.value)} />
                <Input placeholder="Optional commentary..." value={passageNote} onChange={(e) => setPassageNote(e.target.value)} />
                <div className="flex justify-end">
                  <Button type="submit" size="xs" variant="secondary">Save Passage</Button>
                </div>
              </form>
              {detail.annotations.map((a) => (
                <blockquote key={a.id} className="border-l-2 border-signal-warn bg-signal-warnTint/35 px-3 py-2 text-xs space-y-1">
                  <p className="italic text-ink-primary">&ldquo;{a.passage_text}&rdquo;</p>
                  {a.note && <p className="text-ink-secondary">{a.note}</p>}
                </blockquote>
              ))}
            </section>

            {/* Version History */}
            <section className="space-y-2 pt-3 border-t border-line-subtle">
              <h3 className="text-xs font-mono uppercase tracking-wider text-ink-muted flex items-center gap-1.5">
                <History className="h-3.5 w-3.5" /> Version History ({detail.versions.length})
              </h3>
              <div className="space-y-1.5">
                {detail.versions.map((v) => (
                  <div key={v.id} className="flex items-center justify-between text-[11px] font-mono py-1 border-b border-line-subtle last:border-0">
                    <span className="text-ink-primary">v{v.version_number} — {v.change_summary}</span>
                    <span className="text-ink-muted">{formatRelativeTime(v.created_at)}</span>
                  </div>
                ))}
              </div>
            </section>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={deleteId !== null}
        title="Delete Resource?"
        message="This permanently removes the resource, its notes, and annotations from the vault."
        confirmLabel="Delete Permanently"
        onConfirm={confirmDelete}
        onCancel={() => setDeleteId(null)}
      />
    </div>
  );
}
