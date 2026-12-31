import React, { useCallback, useEffect, useState } from 'react';
import { Archive, GitCompare, History, Play, Plus, Trash2 } from 'lucide-react';
import { apiRequest } from '../lib/api';
import { formatRelativeTime } from '../lib/urlUtils';
import { SessionSnapshot } from '../types';
import { useToast } from '../contexts/ToastContext';
import { Badge, Button, ConfirmDialog, Dialog, EmptyState, Input, Select, Textarea } from '../components/ui/Primitives';

interface CompareResult {
  left: { id: string; name: string; tab_count: number };
  right: { id: string; name: string; tab_count: number };
  added_in_right: { title: string; normalized_url: string; domain: string }[];
  removed_from_left: { title: string; normalized_url: string; domain: string }[];
  unchanged: { title: string; normalized_url: string; domain: string }[];
}

export function SessionsPage() {
  const { push } = useToast();
  const [sessions, setSessions] = useState<SessionSnapshot[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [compareLeft, setCompareLeft] = useState('');
  const [compareRight, setCompareRight] = useState('');
  const [diff, setDiff] = useState<CompareResult | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [newName, setNewName] = useState('');
  const [newDesc, setNewDesc] = useState('');
  const [newCat, setNewCat] = useState('Engineering');
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [restoreSelected, setRestoreSelected] = useState<string[]>([]);
  const [skipDuplicates, setSkipDuplicates] = useState(true);

  const load = useCallback(() => {
    apiRequest<SessionSnapshot[]>('/sessions')
      .then((list) => {
        setSessions(list);
        if (list.length > 0 && !selectedId) {
          setSelectedId(list[0].id);
        }
      })
      .catch((err) => push(err instanceof Error ? err.message : 'Failed to load sessions', 'err'));
  }, [push, selectedId]);

  useEffect(() => {
    load();
  }, [load]);

  const active = sessions.find((s) => s.id === selectedId) || sessions[0] || null;

  useEffect(() => {
    if (!active) {
      setRestoreSelected([]);
      return;
    }
    const allUrls = active.windows_manifest.flatMap((w) => w.tabs.map((t) => t.url));
    setRestoreSelected(allUrls);
  }, [active]);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    try {
      const created = await apiRequest<SessionSnapshot>('/sessions', {
        method: 'POST',
        body: JSON.stringify({
          name: newName.trim(),
          description: newDesc.trim(),
          category: newCat.trim(),
          from_open_tabs: true,
        }),
      });
      push('Browser session snapshot saved.', 'ok');
      setNewName('');
      setNewDesc('');
      setCreateOpen(false);
      setSelectedId(created.id);
      load();
    } catch (err) {
      push(err instanceof Error ? err.message : 'Failed to save session', 'err');
    }
  }

  async function handleRestore() {
    if (!active) return;
    try {
      const res = await apiRequest<{ restored_count: number; skipped_duplicates: number; failed_urls: { url: string; reason: string }[] }>(
        `/sessions/${active.id}/restore`,
        {
          method: 'POST',
          body: JSON.stringify({
            selected_urls: restoreSelected,
            skip_duplicates: skipDuplicates,
            mode: 'new_window',
          }),
        }
      );
      push(
        `Restored ${res.restored_count} tab(s); skipped ${res.skipped_duplicates} duplicate(s).` +
          (res.failed_urls.length > 0 ? ` (${res.failed_urls.length} failed validation)` : ''),
        res.failed_urls.length > 0 ? 'warn' : 'ok'
      );
      load();
    } catch (err) {
      push(err instanceof Error ? err.message : 'Restore failed', 'err');
    }
  }

  async function runCompare() {
    if (!compareLeft || !compareRight) return;
    try {
      const res = await apiRequest<CompareResult>(`/sessions/compare?left_id=${compareLeft}&right_id=${compareRight}`);
      setDiff(res);
    } catch (err) {
      push(err instanceof Error ? err.message : 'Comparison failed', 'err');
    }
  }

  async function handleDelete() {
    if (!deleteId) return;
    await apiRequest(`/sessions/${deleteId}`, { method: 'DELETE' });
    push('Session deleted.', 'ok');
    setDeleteId(null);
    setSelectedId(null);
    load();
  }

  return (
    <div className="max-w-7xl mx-auto px-4 lg:px-8 py-6 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line-subtle pb-4">
        <div>
          <h2 className="font-serif text-2xl text-ink-primary">Browser Session History</h2>
          <p className="text-xs text-ink-secondary mt-0.5">Review tabs before restoring, prevent duplicates, and compare snapshots side by side.</p>
        </div>
        <Button variant="primary" size="sm" onClick={() => setCreateOpen(true)}>
          <Plus className="h-3.5 w-3.5" /> Save Current Windows
        </Button>
      </div>

      {sessions.length === 0 ? (
        <EmptyState
          icon={<History className="h-5 w-5" />}
          title="No saved sessions yet"
          description="Save your currently open managed browser windows as a named snapshot to recover exact working context anytime."
          action={<Button variant="primary" size="sm" onClick={() => setCreateOpen(true)}>Save First Snapshot</Button>}
        />
      ) : (
        <div className="grid lg:grid-cols-12 gap-6 items-start">
          {/* Chronological Timeline List */}
          <aside className="lg:col-span-4 space-y-2">
            {sessions.map((s) => (
              <button
                key={s.id}
                onClick={() => setSelectedId(s.id)}
                className={`w-full text-left p-3.5 rounded-md border transition-colors ${
                  active?.id === s.id
                    ? 'bg-surface border-cobalt shadow-sm'
                    : 'bg-surface border-line-subtle hover:border-line-strong'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <span className="text-sm font-semibold text-ink-primary truncate">{s.name}</span>
                  <Badge tone="muted">{s.category}</Badge>
                </div>
                {s.description && <p className="text-xs text-ink-secondary mt-1 line-clamp-1">{s.description}</p>}
                <div className="flex items-center justify-between text-[11px] font-mono text-ink-muted mt-2 tabular-nums">
                  <span>{s.window_count}w · {s.tab_count} tabs</span>
                  <span>{formatRelativeTime(s.updated_at)}</span>
                </div>
              </button>
            ))}
          </aside>

          {/* Snapshot Review & Restore Canvas */}
          <section className="lg:col-span-8 space-y-5">
            {active && (
              <div className="bg-surface border border-line-subtle rounded-lg overflow-hidden">
                <div className="p-5 border-b border-line-subtle flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <h3 className="font-serif text-xl text-ink-primary">{active.name}</h3>
                      <Badge tone="cobalt">{active.restore_count} restores</Badge>
                    </div>
                    {active.description && <p className="text-xs text-ink-secondary mt-1">{active.description}</p>}
                  </div>
                  <div className="flex items-center gap-2">
                    <Button variant="danger" size="xs" onClick={() => setDeleteId(active.id)}>
                      <Trash2 className="h-3 w-3" /> Delete
                    </Button>
                    <Button variant="primary" size="sm" onClick={handleRestore}>
                      <Play className="h-3.5 w-3.5" /> Restore Selected ({restoreSelected.length})
                    </Button>
                  </div>
                </div>

                <div className="px-5 py-2.5 bg-canvas border-b border-line-subtle flex items-center justify-between text-xs">
                  <label className="inline-flex items-center gap-2 text-ink-secondary cursor-pointer">
                    <input type="checkbox" checked={skipDuplicates} onChange={(e) => setSkipDuplicates(e.target.checked)} />
                    Skip URLs already open in Browser Core (prevents duplicate restoration)
                  </label>
                  <span className="font-mono text-ink-muted">{active.tab_count} total tabs</span>
                </div>

                <div className="p-5 space-y-4">
                  {active.windows_manifest.map((win, wi) => (
                    <div key={`${win.label}-${wi}`} className="border border-line-subtle rounded-md overflow-hidden">
                      <div className="px-3.5 py-2 bg-recessed text-xs font-medium text-ink-primary flex justify-between">
                        <span>{win.label}</span>
                        <span className="font-mono text-ink-muted">{win.tabs.length} tabs</span>
                      </div>
                      <div className="divide-y divide-line-subtle">
                        {win.tabs.map((t, ti) => {
                          const checked = restoreSelected.includes(t.url);
                          return (
                            <label key={`${t.url}-${ti}`} className="px-3.5 py-2 flex items-center gap-2.5 text-xs hover:bg-canvas cursor-pointer">
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() =>
                                  setRestoreSelected((prev) =>
                                    checked ? prev.filter((u) => u !== t.url) : [...prev, t.url]
                                  )
                                }
                              />
                              <div className="min-w-0 flex-1">
                                <div className="font-medium text-ink-primary truncate">{t.title}</div>
                                <div className="font-mono text-[11px] text-ink-muted truncate">{t.url}</div>
                              </div>
                            </label>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Compare Two Sessions Diff Panel */}
            {sessions.length >= 2 && (
              <div className="bg-surface border border-line-subtle rounded-lg p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-xs font-mono uppercase tracking-wider text-ink-muted flex items-center gap-1.5">
                    <GitCompare className="h-3.5 w-3.5" /> Compare Two Sessions
                  </h3>
                  <div className="flex flex-wrap items-center gap-2">
                    <Select value={compareLeft} onChange={(e) => setCompareLeft(e.target.value)} className="h-8 text-xs">
                      <option value="">Base session...</option>
                      {sessions.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                    </Select>
                    <Select value={compareRight} onChange={(e) => setCompareRight(e.target.value)} className="h-8 text-xs">
                      <option value="">Compare with...</option>
                      {sessions.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                    </Select>
                    <Button size="sm" variant="secondary" onClick={runCompare}>Compare Diff</Button>
                  </div>
                </div>

                {diff && (
                  <div className="grid md:grid-cols-3 gap-3 text-xs">
                    <div className="border border-signal-ok/25 bg-signal-okTint/35 rounded p-3 space-y-1.5">
                      <div className="font-mono font-semibold text-signal-ok">Added ({diff.added_in_right.length})</div>
                      {diff.added_in_right.map((x) => (
                        <div key={x.normalized_url} className="font-mono text-[11px] truncate text-ink-primary">+ {x.title}</div>
                      ))}
                    </div>
                    <div className="border border-signal-err/25 bg-signal-errTint/35 rounded p-3 space-y-1.5">
                      <div className="font-mono font-semibold text-signal-err">Removed ({diff.removed_from_left.length})</div>
                      {diff.removed_from_left.map((x) => (
                        <div key={x.normalized_url} className="font-mono text-[11px] truncate text-ink-primary">- {x.title}</div>
                      ))}
                    </div>
                    <div className="border border-line-subtle bg-canvas rounded p-3 space-y-1.5">
                      <div className="font-mono font-semibold text-ink-secondary">Unchanged ({diff.unchanged.length})</div>
                      {diff.unchanged.map((x) => (
                        <div key={x.normalized_url} className="font-mono text-[11px] truncate text-ink-secondary">= {x.title}</div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </section>
        </div>
      )}

      <Dialog open={createOpen} onClose={() => setCreateOpen(false)} title="Save Browser Session Snapshot">
        <form onSubmit={handleCreate} className="space-y-3">
          <div>
            <label className="block text-xs font-medium text-ink-secondary mb-1">Session Name</label>
            <Input required value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="API Migration Debug Environment" />
          </div>
          <div>
            <label className="block text-xs font-medium text-ink-secondary mb-1">Category</label>
            <Input value={newCat} onChange={(e) => setNewCat(e.target.value)} placeholder="Engineering / Research / Client" />
          </div>
          <div>
            <label className="block text-xs font-medium text-ink-secondary mb-1">Description</label>
            <Textarea rows={2} value={newDesc} onChange={(e) => setNewDesc(e.target.value)} placeholder="What context does this snapshot capture?" />
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setCreateOpen(false)}>Cancel</Button>
            <Button type="submit" variant="primary">Save Snapshot</Button>
          </div>
        </form>
      </Dialog>

      <ConfirmDialog
        open={deleteId !== null}
        title="Delete Saved Session?"
        message="This removes the snapshot and its restoration history permanently."
        confirmLabel="Delete Session"
        onConfirm={handleDelete}
        onCancel={() => setDeleteId(null)}
      />
    </div>
  );
}
