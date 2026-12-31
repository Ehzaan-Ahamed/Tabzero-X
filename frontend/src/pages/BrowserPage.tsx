import React, { useCallback, useEffect, useState } from 'react';
import {
  Archive,
  CheckSquare,
  Copy,
  Download,
  ExternalLink,
  Filter,
  FolderPlus,
  Globe,
  Layers,
  Pin,
  PinOff,
  Plus,
  RefreshCw,
  Search,
  Square,
  Trash2,
  Wand2,
} from 'lucide-react';
import { apiRequest } from '../lib/api';
import { BrowserTabItem, CollectionItemSummary } from '../types';
import { useToast } from '../contexts/ToastContext';
import { Badge, Button, ConfirmDialog, Dialog, Input, Select, Textarea } from '../components/ui/Primitives';

interface BrowserStateResponse {
  devices: { id: string; name: string; browser_name: string; extension_version: string; last_synced_at: string }[];
  windows: { id: string; label: string; is_focused: boolean; tab_count: number }[];
  groups: { name: string; count: number }[];
  domains: { domain: string; count: number }[];
  tabs: BrowserTabItem[];
  duplicate_groups: { fingerprint: string; normalized_url: string; count: number; tab_ids: string[] }[];
  summary: {
    total_open: number;
    filtered_count: number;
    duplicate_tabs: number;
    pinned_count: number;
    tracking_params_stripped: number;
  };
}

export function BrowserPage() {
  const { push } = useToast();
  const [state, setState] = useState<BrowserStateResponse | null>(null);
  const [collections, setCollections] = useState<CollectionItemSummary[]>([]);
  const [loading, setLoading] = useState(true);

  // Filters
  const [search, setSearch] = useState('');
  const [activeWindow, setActiveWindow] = useState('');
  const [activeGroup, setActiveGroup] = useState('');
  const [duplicatesOnly, setDuplicatesOnly] = useState(false);
  const [pinnedOnly, setPinnedOnly] = useState(false);
  const [sort, setSort] = useState('index');

  // Selection & Inspector
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [focusedTabId, setFocusedTabId] = useState<string | null>(null);
  const [confirmClose, setConfirmClose] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [importText, setImportText] = useState('');
  const [importLabel, setImportLabel] = useState('Imported Batch');
  const [saveColId, setSaveColId] = useState('');
  const [groupInput, setGroupInput] = useState('');
  const [renameTarget, setRenameTarget] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState('');

  const loadState = useCallback(() => {
    setLoading(true);
    const params = new URLSearchParams();
    if (search.trim()) params.set('search', search.trim());
    if (activeWindow) params.set('window_id', activeWindow);
    if (activeGroup) params.set('group', activeGroup);
    if (duplicatesOnly) params.set('duplicates_only', 'true');
    if (pinnedOnly) params.set('pinned_only', 'true');
    params.set('sort', sort);

    Promise.all([
      apiRequest<BrowserStateResponse>(`/browser/state?${params.toString()}`),
      apiRequest<CollectionItemSummary[]>('/collections'),
    ])
      .then(([bState, colls]) => {
        setState(bState);
        setCollections(colls);
      })
      .catch((err) => push(err instanceof Error ? err.message : 'Failed to load browser tabs', 'err'))
      .finally(() => setLoading(false));
  }, [search, activeWindow, activeGroup, duplicatesOnly, pinnedOnly, sort, push]);

  useEffect(() => {
    loadState();
  }, [loadState]);

  const focusedTab = state?.tabs.find((t) => t.id === focusedTabId) || state?.tabs[0] || null;

  function toggleSelect(id: string) {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  }

  function selectAllVisible() {
    if (!state) return;
    if (selectedIds.length === state.tabs.length) setSelectedIds([]);
    else setSelectedIds(state.tabs.map((t) => t.id));
  }

  function selectDuplicateExtras() {
    if (!state) return;
    const extras: string[] = [];
    state.duplicate_groups.forEach((dg) => {
      extras.push(...dg.tab_ids.slice(1));
    });
    setSelectedIds(extras);
    push(`Selected ${extras.length} duplicate tab(s) for review.`, 'info');
  }

  async function runBulk(action: string, extra: Record<string, unknown> = {}) {
    if (selectedIds.length === 0) return;
    try {
      const res = await apiRequest<{ affected: number }>('/browser/bulk-action', {
        method: 'POST',
        body: JSON.stringify({ tab_ids: selectedIds, action, ...extra }),
      });
      push(`Applied '${action}' to ${res.affected} tab(s).`, 'ok');
      setSelectedIds([]);
      setConfirmClose(false);
      loadState();
    } catch (err) {
      push(err instanceof Error ? err.message : 'Bulk action failed', 'err');
    }
  }

  async function handleAutoGroup() {
    try {
      const res = await apiRequest<{ updated_tabs: number }>('/browser/auto-group', { method: 'POST' });
      push(`Grouped ${res.updated_tabs} tab(s) using domain classification rules.`, 'ok');
      loadState();
    } catch (err) {
      push(err instanceof Error ? err.message : 'Auto-group failed', 'err');
    }
  }

  async function handleSaveSession() {
    const name = window.prompt('Name this browser session snapshot:', `Snapshot ${new Date().toLocaleDateString()}`);
    if (!name) return;
    try {
      await apiRequest('/sessions', {
        method: 'POST',
        body: JSON.stringify({ name, from_open_tabs: true, category: 'Captured' }),
      });
      push('Saved current browser windows as a session snapshot.', 'ok');
    } catch (err) {
      push(err instanceof Error ? err.message : 'Failed to save session', 'err');
    }
  }

  async function handleImport(e: React.FormEvent) {
    e.preventDefault();
    if (!importText.trim()) return;
    try {
      const res = await apiRequest<{ imported_count: number }>('/browser/import-urls', {
        method: 'POST',
        body: JSON.stringify({ window_label: importLabel, raw_text: importText, auto_group: true }),
      });
      push(`Imported ${res.imported_count} URL(s) into managed window.`, 'ok');
      setImportText('');
      setImportOpen(false);
      loadState();
    } catch (err) {
      push(err instanceof Error ? err.message : 'Import failed', 'err');
    }
  }

  async function togglePin(tab: BrowserTabItem) {
    try {
      await apiRequest(`/browser/tabs/${tab.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ is_pinned: !tab.is_pinned }),
      });
      loadState();
    } catch (err) {
      push(err instanceof Error ? err.message : 'Failed to update pin', 'err');
    }
  }

  async function handleRenameGroup(e: React.FormEvent) {
    e.preventDefault();
    if (!renameTarget) return;
    try {
      await apiRequest('/browser/groups/rename', {
        method: 'POST',
        body: JSON.stringify({ old_name: renameTarget, new_name: renameValue }),
      });
      push('Group updated.', 'ok');
      setRenameTarget(null);
      setActiveGroup('');
      loadState();
    } catch (err) {
      push(err instanceof Error ? err.message : 'Rename failed', 'err');
    }
  }

  return (
    <div className="h-[calc(100vh-160px)] min-h-[520px] max-w-[1440px] mx-auto px-4 sm:px-6 flex flex-col">
      <div className="flex-1 min-h-0 flex flex-col surface-card rounded-[26px] overflow-hidden">
      {/* Dense IDE Workbench Toolbar */}
      <div className="bg-surface border-b border-line-subtle px-4 py-2 flex flex-wrap items-center justify-between gap-2 shrink-0">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="h-3.5 w-3.5 text-ink-muted absolute left-2.5 top-1/2 -translate-y-1/2" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filter tabs, URLs, domains..."
              className="pl-8 h-8 w-56 text-xs font-mono"
            />
          </div>
          <Select value={sort} onChange={(e) => setSort(e.target.value)} className="h-8 text-xs">
            <option value="index">Sort: Window Order</option>
            <option value="domain">Sort: Domain</option>
            <option value="title">Sort: Title</option>
            <option value="recent">Sort: Recent</option>
          </Select>
          <button
            onClick={() => setDuplicatesOnly((v) => !v)}
            className={`h-8 px-2.5 text-xs font-mono rounded border transition-colors ${
              duplicatesOnly ? 'bg-signal-warnTint text-signal-warn border-signal-warn/30' : 'bg-surface border-line-subtle text-ink-secondary hover:bg-hoverwash'
            }`}
          >
            Duplicates ({state?.summary.duplicate_tabs ?? 0})
          </button>
          <button
            onClick={() => setPinnedOnly((v) => !v)}
            className={`h-8 px-2.5 text-xs font-mono rounded border transition-colors ${
              pinnedOnly ? 'bg-cobalt-tint text-cobalt border-cobalt/30' : 'bg-surface border-line-subtle text-ink-secondary hover:bg-hoverwash'
            }`}
          >
            Pinned ({state?.summary.pinned_count ?? 0})
          </button>
        </div>

        <div className="flex items-center gap-1.5">
          <Button variant="secondary" size="sm" onClick={handleAutoGroup}>
            <Wand2 className="h-3.5 w-3.5" /> Auto-Group Rules
          </Button>
          <Button variant="secondary" size="sm" onClick={handleSaveSession}>
            <Archive className="h-3.5 w-3.5" /> Snapshot Session
          </Button>
          <Button variant="primary" size="sm" onClick={() => setImportOpen(true)}>
            <Plus className="h-3.5 w-3.5" /> Import URLs
          </Button>
          <Button variant="ghost" size="sm" onClick={loadState} aria-label="Refresh tabs">
            <RefreshCw className="h-3.5 w-3.5" />
          </Button>
        </div>
      </div>

      {/* Bulk Action Contextual Bar */}
      {selectedIds.length > 0 && (
        <div className="bg-cobalt-tint border-b border-cobalt/25 px-4 py-1.5 flex flex-wrap items-center justify-between gap-2 text-xs shrink-0">
          <span className="font-mono font-semibold text-cobalt">{selectedIds.length} tab(s) selected</span>
          <div className="flex flex-wrap items-center gap-1.5">
            <div className="flex items-center gap-1">
              <Input
                value={groupInput}
                onChange={(e) => setGroupInput(e.target.value)}
                placeholder="Group name..."
                className="h-7 w-32 text-xs"
              />
              <Button size="xs" variant="secondary" onClick={() => runBulk('group', { group_name: groupInput })}>
                <Layers className="h-3 w-3" /> Group
              </Button>
            </div>
            <div className="flex items-center gap-1">
              <Select value={saveColId} onChange={(e) => setSaveColId(e.target.value)} className="h-7 text-xs">
                <option value="">Vault only</option>
                {collections.map((c) => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </Select>
              <Button size="xs" variant="primary" onClick={() => runBulk('save_to_vault', { collection_id: saveColId || null })}>
                <FolderPlus className="h-3 w-3" /> Save
              </Button>
            </div>
            <Button size="xs" variant="secondary" onClick={() => runBulk('pin')}>Pin</Button>
            <Button size="xs" variant="secondary" onClick={() => runBulk('unpin')}>Unpin</Button>
            <Button size="xs" variant="danger" onClick={() => setConfirmClose(true)}>
              <Trash2 className="h-3 w-3" /> Close Selected
            </Button>
          </div>
        </div>
      )}

      {/* 3-Pane Split Workbench */}
      <div className="flex-1 min-h-0 grid lg:grid-cols-12 divide-y lg:divide-y-0 lg:divide-x divide-line-subtle overflow-hidden">
        {/* Left Pane: Windows & Rule Groups */}
        <aside className="lg:col-span-2 bg-recessed/50 overflow-y-auto p-3 space-y-4">
          <div>
            <div className="text-[10px] font-mono uppercase tracking-wider text-ink-muted px-2 mb-1.5">Windows</div>
            <button
              onClick={() => { setActiveWindow(''); setActiveGroup(''); }}
              className={`w-full flex items-center justify-between px-2 py-1 rounded text-xs ${!activeWindow && !activeGroup ? 'bg-surface font-medium text-cobalt border border-line-subtle' : 'text-ink-secondary hover:bg-hoverwash'}`}
            >
              <span>All Windows</span>
              <span className="font-mono tabular-nums">{state?.summary.total_open ?? 0}</span>
            </button>
            <div className="space-y-0.5 mt-1">
              {state?.windows.map((w) => (
                <button
                  key={w.id}
                  onClick={() => setActiveWindow(w.id === activeWindow ? '' : w.id)}
                  className={`w-full flex items-center justify-between px-2 py-1 rounded text-xs ${activeWindow === w.id ? 'bg-surface font-medium text-cobalt border border-line-subtle' : 'text-ink-secondary hover:bg-hoverwash'}`}
                >
                  <span className="truncate">{w.label}</span>
                  <span className="font-mono tabular-nums">{w.tab_count}</span>
                </button>
              ))}
            </div>
          </div>

          <div>
            <div className="text-[10px] font-mono uppercase tracking-wider text-ink-muted px-2 mb-1.5">Rule Groups</div>
            <div className="space-y-0.5">
              {state?.groups.map((g) => (
                <div key={g.name} className="group flex items-center justify-between gap-1">
                  <button
                    onClick={() => setActiveGroup(g.name === activeGroup ? '' : g.name)}
                    className={`flex-1 flex items-center justify-between px-2 py-1 rounded text-xs ${activeGroup === g.name ? 'bg-surface font-medium text-cobalt border border-line-subtle' : 'text-ink-secondary hover:bg-hoverwash'}`}
                  >
                    <span className="truncate">{g.name}</span>
                    <span className="font-mono tabular-nums">{g.count}</span>
                  </button>
                  <button
                    onClick={() => { setRenameTarget(g.name); setRenameValue(g.name); }}
                    title="Rename or merge group"
                    className="opacity-0 group-hover:opacity-100 text-[10px] text-ink-muted hover:text-cobalt px-1"
                  >
                    Edit
                  </button>
                </div>
              ))}
            </div>
          </div>

          {(state?.summary.duplicate_tabs ?? 0) > 0 && (
            <div className="p-2.5 rounded border border-signal-warn/30 bg-signal-warnTint text-[11px] space-y-2">
              <div className="font-mono font-semibold text-signal-warn">
                {state?.summary.duplicate_tabs} duplicate(s) detected
              </div>
              <button
                onClick={selectDuplicateExtras}
                className="w-full py-1 px-2 rounded bg-surface border border-signal-warn/30 text-signal-warn font-medium hover:bg-canvas"
              >
                Select Extra Copies
              </button>
            </div>
          )}
        </aside>

        {/* Center Pane: Compact Monospaced Tab Ledger */}
        <section className="lg:col-span-7 flex flex-col min-h-0 bg-surface">
          <div className="px-3 py-1.5 border-b border-line-subtle bg-canvas/70 flex items-center justify-between text-[11px] font-mono text-ink-muted shrink-0">
            <button onClick={selectAllVisible} className="inline-flex items-center gap-1.5 hover:text-ink-primary">
              {state && state.tabs.length > 0 && selectedIds.length === state.tabs.length ? (
                <CheckSquare className="h-3.5 w-3.5 text-cobalt" />
              ) : (
                <Square className="h-3.5 w-3.5" />
              )}
              <span>Select all ({state?.tabs.length ?? 0})</span>
            </button>
            <span>{state?.summary.tracking_params_stripped ?? 0} URLs cleaned</span>
          </div>

          <div className="flex-1 overflow-y-auto divide-y divide-line-subtle">
            {loading && !state ? (
              <div className="p-8 text-center text-xs font-mono text-ink-muted">Loading tab ledger...</div>
            ) : state && state.tabs.length > 0 ? (
              state.tabs.map((tab) => {
                const selected = selectedIds.includes(tab.id);
                const focused = focusedTab?.id === tab.id;
                return (
                  <div
                    key={tab.id}
                    onClick={() => setFocusedTabId(tab.id)}
                    className={`px-3 py-2 flex items-center gap-2.5 text-xs cursor-pointer transition-colors ${
                      focused ? 'bg-cobalt-tint/45' : 'hover:bg-canvas'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={selected}
                      onChange={() => toggleSelect(tab.id)}
                      onClick={(e) => e.stopPropagation()}
                      aria-label={`Select ${tab.title}`}
                      className="rounded border-line-strong text-cobalt shrink-0"
                    />
                    <button
                      onClick={(e) => { e.stopPropagation(); togglePin(tab); }}
                      aria-label={tab.is_pinned ? 'Unpin tab' : 'Pin tab'}
                      className={`shrink-0 ${tab.is_pinned ? 'text-cobalt' : 'text-ink-muted/40 hover:text-ink-primary'}`}
                    >
                      {tab.is_pinned ? <Pin className="h-3.5 w-3.5" /> : <PinOff className="h-3.5 w-3.5" />}
                    </button>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="font-medium text-ink-primary truncate">{tab.title}</span>
                        {tab.is_duplicate && <Badge tone="warn">DUP ×{tab.duplicate_count}</Badge>}
                        {tab.stripped_params.length > 0 && <Badge tone="ok">-{tab.stripped_params.length} tracking</Badge>}
                      </div>
                      <div className="font-mono text-[11px] text-ink-muted truncate">{tab.normalized_url}</div>
                    </div>
                    {tab.group_name && <Badge tone="muted" className="hidden sm:inline-flex">{tab.group_name}</Badge>}
                    <a
                      href={tab.url}
                      target="_blank"
                      rel="noreferrer"
                      onClick={(e) => e.stopPropagation()}
                      className="text-ink-muted hover:text-cobalt shrink-0 p-1"
                      aria-label="Open tab URL"
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                    </a>
                  </div>
                );
              })
            ) : (
              <div className="p-12 text-center space-y-2">
                <Globe className="h-6 w-6 text-ink-muted mx-auto" />
                <div className="text-sm font-medium text-ink-primary">No tabs match current view</div>
                <p className="text-xs text-ink-muted max-w-sm mx-auto">
                  Connect the Chrome Manifest V3 extension to sync live tabs, or use <strong>Import URLs</strong> to triage a batch manually.
                </p>
              </div>
            )}
          </div>
        </section>

        {/* Right Pane: Contextual Normalization & Duplicate Inspector */}
        <aside className="lg:col-span-3 bg-canvas overflow-y-auto p-4 space-y-4">
          <div className="text-[10px] font-mono uppercase tracking-wider text-ink-muted">Tab Inspector</div>
          {focusedTab ? (
            <div className="space-y-4 text-xs">
              <div>
                <h3 className="text-sm font-semibold text-ink-primary leading-snug">{focusedTab.title}</h3>
                <div className="flex flex-wrap gap-1.5 mt-2">
                  <Badge tone="cobalt">{focusedTab.domain}</Badge>
                  <Badge tone="muted">{focusedTab.group_name || 'Ungrouped'}</Badge>
                  {focusedTab.is_duplicate && <Badge tone="warn">Duplicate Copy</Badge>}
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="text-[10px] font-mono uppercase text-ink-muted">Original URL</div>
                <div className="font-mono text-[11px] bg-surface border border-line-subtle rounded p-2 break-all text-ink-secondary">
                  {focusedTab.url}
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="text-[10px] font-mono uppercase text-ink-muted">Normalized Canonical URL</div>
                <div className="font-mono text-[11px] bg-surface border border-line-subtle rounded p-2 break-all text-ink-primary">
                  {focusedTab.normalized_url}
                </div>
              </div>

              {focusedTab.stripped_params.length > 0 && (
                <div className="p-2.5 rounded border border-signal-ok/25 bg-signal-okTint text-signal-ok font-mono text-[11px]">
                  Removed tracking parameters: {focusedTab.stripped_params.join(', ')}
                </div>
              )}

              <div className="space-y-1">
                <div className="text-[10px] font-mono uppercase text-ink-muted">SHA-256 Fingerprint</div>
                <div className="font-mono text-[10px] text-ink-muted break-all">{focusedTab.url_fingerprint}</div>
              </div>

              <div className="pt-2 border-t border-line-subtle flex flex-wrap gap-2">
                <Button
                  size="xs"
                  variant="secondary"
                  onClick={() => {
                    navigator.clipboard?.writeText(focusedTab.normalized_url);
                    push('Normalized URL copied.', 'ok');
                  }}
                >
                  <Copy className="h-3 w-3" /> Copy Clean URL
                </Button>
                <Button
                  size="xs"
                  variant="primary"
                  onClick={async () => {
                    await apiRequest('/browser/bulk-action', {
                      method: 'POST',
                      body: JSON.stringify({ tab_ids: [focusedTab.id], action: 'save_to_vault' }),
                    });
                    push('Saved tab into Knowledge Vault.', 'ok');
                    loadState();
                  }}
                >
                  <FolderPlus className="h-3 w-3" /> Save to Vault
                </Button>
              </div>
            </div>
          ) : (
            <p className="text-xs text-ink-muted">Select any tab row to inspect URL normalization, tracking parameters, and fingerprint metadata.</p>
          )}
        </aside>
      </div>

      {/* Confirm Bulk Close */}
      <ConfirmDialog
        open={confirmClose}
        title="Close Selected Tabs?"
        message={`This marks ${selectedIds.length} tab(s) as closed in your TABZERO X workbench. Save them to the Knowledge Vault or a Session Snapshot first if you want to restore them later.`}
        confirmLabel={`Close ${selectedIds.length} Tab(s)`}
        onConfirm={() => runBulk('close')}
        onCancel={() => setConfirmClose(false)}
      />

      {/* Import URLs Modal */}
      <Dialog open={importOpen} onClose={() => setImportOpen(false)} title="Import URLs / Tabs Batch" description="Paste one URL per line, or 'Title | https://...' format.">
        <form onSubmit={handleImport} className="space-y-3">
          <div>
            <label className="block text-xs font-medium text-ink-secondary mb-1">Window Label</label>
            <Input value={importLabel} onChange={(e) => setImportLabel(e.target.value)} />
          </div>
          <div>
            <label className="block text-xs font-medium text-ink-secondary mb-1">URLs (newline-separated)</label>
            <Textarea
              rows={7}
              placeholder={"FastAPI Docs | https://fastapi.tiangolo.com/?utm_source=demo\nhttps://github.com/fastapi/fastapi"}
              value={importText}
              onChange={(e) => setImportText(e.target.value)}
              className="font-mono text-xs"
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setImportOpen(false)}>Cancel</Button>
            <Button type="submit" variant="primary">Import &amp; Normalize</Button>
          </div>
        </form>
      </Dialog>

      {/* Rename / Merge Group Modal */}
      <Dialog open={renameTarget !== null} onClose={() => setRenameTarget(null)} title={`Rename / Merge Group "${renameTarget}"`} width="max-w-sm">
        <form onSubmit={handleRenameGroup} className="space-y-3">
          <p className="text-xs text-ink-muted">Enter an existing group name to merge tabs into it.</p>
          <Input value={renameValue} onChange={(e) => setRenameValue(e.target.value)} required />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setRenameTarget(null)}>Cancel</Button>
            <Button type="submit" variant="primary">Apply Rename</Button>
          </div>
        </form>
      </Dialog>
      </div>
    </div>
  );
}
