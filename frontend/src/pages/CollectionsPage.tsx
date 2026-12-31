import React, { useCallback, useEffect, useState } from 'react';
import {
  ArrowRight,
  Download,
  FolderTree,
  GripVertical,
  Merge,
  Plus,
  Share2,
  Trash2,
} from 'lucide-react';
import { apiRequest, downloadWithAuth } from '../lib/api';
import { CollectionItemSummary } from '../types';
import { useToast } from '../contexts/ToastContext';
import { Badge, Button, ConfirmDialog, Dialog, EmptyState, Input, Select, Textarea } from '../components/ui/Primitives';

interface CollResource {
  id: string;
  title: string;
  url: string;
  domain: string;
  resource_type: string;
  reading_status: string;
  tags: string[];
}

export function CollectionsPage() {
  const { push } = useToast();
  const [collections, setCollections] = useState<CollectionItemSummary[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [items, setItems] = useState<CollResource[]>([]);
  const [draggedResId, setDraggedResId] = useState<string | null>(null);
  const [dropTargetId, setDropTargetId] = useState<string | null>(null);

  const [createOpen, setCreateOpen] = useState(false);
  const [cName, setCName] = useState('');
  const [cDesc, setCDesc] = useState('');
  const [cParent, setCParent] = useState('');

  const [mergeOpen, setMergeOpen] = useState(false);
  const [mergeSrc, setMergeSrc] = useState('');
  const [mergeDst, setMergeDst] = useState('');
  const [deleteId, setDeleteId] = useState<string | null>(null);

  const loadCollections = useCallback(() => {
    apiRequest<CollectionItemSummary[]>('/collections')
      .then((list) => {
        setCollections(list);
        if (list.length > 0 && (!activeId || !list.some((c) => c.id === activeId))) {
          setActiveId(list[0].id);
        }
      })
      .catch((err) => push(err instanceof Error ? err.message : 'Failed to load collections', 'err'));
  }, [activeId, push]);

  const loadItems = useCallback((id: string) => {
    apiRequest<CollResource[]>(`/collections/${id}/items`)
      .then(setItems)
      .catch(() => setItems([]));
  }, []);

  useEffect(() => {
    loadCollections();
  }, [loadCollections]);

  useEffect(() => {
    if (activeId) loadItems(activeId);
  }, [activeId, loadItems]);

  const active = collections.find((c) => c.id === activeId) || null;

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    const created = await apiRequest<CollectionItemSummary>('/collections', {
      method: 'POST',
      body: JSON.stringify({ name: cName.trim(), description: cDesc.trim(), parent_id: cParent || null }),
    });
    push('Collection created.', 'ok');
    setCName('');
    setCDesc('');
    setCParent('');
    setCreateOpen(false);
    setActiveId(created.id);
    loadCollections();
  }

  async function transferResource(resourceId: string, targetCollectionId: string, mode: 'move' | 'copy' = 'move') {
    if (!activeId || targetCollectionId === activeId) return;
    await apiRequest(`/collections/${activeId}/transfer`, {
      method: 'POST',
      body: JSON.stringify({ resource_id: resourceId, target_collection_id: targetCollectionId, mode }),
    });
    push(mode === 'move' ? 'Moved resource to collection.' : 'Copied resource to collection.', 'ok');
    loadItems(activeId);
    loadCollections();
  }

  async function handleToggleShare() {
    if (!active) return;
    await apiRequest(`/collections/${active.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ is_shared: !active.is_shared }),
    });
    push(active.is_shared ? 'Collection set to private.' : 'Collection shared with workspace.', 'ok');
    loadCollections();
  }

  async function handleMerge(e: React.FormEvent) {
    e.preventDefault();
    if (!mergeSrc || !mergeDst) return;
    const res = await apiRequest<{ moved: number }>('/collections/merge', {
      method: 'POST',
      body: JSON.stringify({ source_collection_id: mergeSrc, target_collection_id: mergeDst, delete_source: true }),
    });
    push(`Merged ${res.moved} item(s) cleanly.`, 'ok');
    setMergeOpen(false);
    setActiveId(mergeDst);
    loadCollections();
  }

  async function handleDelete() {
    if (!deleteId) return;
    await apiRequest(`/collections/${deleteId}`, { method: 'DELETE' });
    push('Collection removed.', 'ok');
    setDeleteId(null);
    setActiveId(null);
    loadCollections();
  }

  const rootColls = collections.filter((c) => !c.parent_id);

  function renderTreeNode(c: CollectionItemSummary, depth = 0) {
    const children = collections.filter((child) => child.parent_id === c.id);
    const isDropOver = dropTargetId === c.id;
    return (
      <div key={c.id}>
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDropTargetId(c.id);
          }}
          onDragLeave={() => setDropTargetId(null)}
          onDrop={(e) => {
            e.preventDefault();
            setDropTargetId(null);
            const rid = e.dataTransfer.getData('text/plain') || draggedResId;
            if (rid) transferResource(rid, c.id, 'move');
          }}
          onClick={() => setActiveId(c.id)}
          style={{ paddingLeft: `${10 + depth * 16}px` }}
          className={`flex items-center justify-between pr-2.5 py-1.5 rounded text-xs cursor-pointer transition-colors ${
            isDropOver
              ? 'bg-cobalt text-cobalt-ink font-semibold'
              : activeId === c.id
              ? 'bg-surface border border-line-subtle text-cobalt font-medium'
              : 'text-ink-secondary hover:bg-hoverwash'
          }`}
        >
          <span className="truncate flex items-center gap-1.5">
            {c.name}
            {c.is_shared && <Share2 className="h-3 w-3 opacity-70" />}
          </span>
          <span className="font-mono tabular-nums opacity-75">{c.item_count}</span>
        </div>
        {children.map((ch) => renderTreeNode(ch, depth + 1))}
      </div>
    );
  }

  return (
    <div className="max-w-7xl mx-auto px-4 lg:px-8 py-6 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line-subtle pb-4">
        <div>
          <h2 className="font-serif text-2xl text-ink-primary">Collections &amp; Taxonomy</h2>
          <p className="text-xs text-ink-secondary mt-0.5">
            Drag any resource onto a collection on the left (or use the Move menu for keyboard access).
          </p>
        </div>
        <div className="flex items-center gap-2">
          {collections.length >= 2 && (
            <Button size="sm" variant="secondary" onClick={() => setMergeOpen(true)}>
              <Merge className="h-3.5 w-3.5" /> Merge
            </Button>
          )}
          <Button size="sm" variant="primary" onClick={() => setCreateOpen(true)}>
            <Plus className="h-3.5 w-3.5" /> New Collection
          </Button>
        </div>
      </div>

      {collections.length === 0 ? (
        <EmptyState
          icon={<FolderTree className="h-5 w-5" />}
          title="No collections created yet"
          description="Create nested collections to organize resources across projects, clients, or reference topics."
          action={<Button variant="primary" size="sm" onClick={() => setCreateOpen(true)}>Create First Collection</Button>}
        />
      ) : (
        <div className="grid lg:grid-cols-12 gap-6 items-start">
          {/* Left Nested Collection Drop Tree */}
          <aside className="lg:col-span-3 bg-recessed/60 border border-line-subtle rounded-lg p-3 space-y-1">
            <div className="text-[10px] font-mono uppercase tracking-wider text-ink-muted px-2 mb-1.5">
              Drop Targets (Drag Here)
            </div>
            {rootColls.map((c) => renderTreeNode(c))}
          </aside>

          {/* Right Organizer Surface */}
          <section className="lg:col-span-9 space-y-4">
            {active && (
              <div className="bg-surface border border-line-subtle rounded-lg overflow-hidden">
                <div className="p-4 border-b border-line-subtle flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <h3 className="font-serif text-xl text-ink-primary">{active.name}</h3>
                      {active.is_shared && <Badge tone="cobalt">SHARED</Badge>}
                    </div>
                    {active.description && <p className="text-xs text-ink-secondary mt-0.5">{active.description}</p>}
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Button size="xs" variant="secondary" onClick={handleToggleShare}>
                      <Share2 className="h-3 w-3" /> {active.is_shared ? 'Make Private' : 'Share'}
                    </Button>
                    <Button size="xs" variant="secondary" onClick={() => downloadWithAuth(`/collections/${active.id}/export?format=html`, `${active.name}.html`)}>
                      <Download className="h-3 w-3" /> HTML Bookmarks
                    </Button>
                    <Button size="xs" variant="secondary" onClick={() => downloadWithAuth(`/collections/${active.id}/export?format=json`, `${active.name}.json`)}>
                      JSON
                    </Button>
                    <Button size="xs" variant="danger" onClick={() => setDeleteId(active.id)}>
                      <Trash2 className="h-3 w-3" />
                    </Button>
                  </div>
                </div>

                <div className="divide-y divide-line-subtle">
                  {items.length === 0 ? (
                    <div className="p-10 text-center text-xs text-ink-muted">
                      This collection is empty. Save items here from Browser Core or drag items from another collection.
                    </div>
                  ) : (
                    items.map((item) => (
                      <div
                        key={item.id}
                        draggable
                        onDragStart={(e) => {
                          setDraggedResId(item.id);
                          e.dataTransfer.setData('text/plain', item.id);
                        }}
                        onDragEnd={() => setDraggedResId(null)}
                        className="px-4 py-3 flex items-center gap-3 hover:bg-canvas cursor-grab active:cursor-grabbing"
                      >
                        <GripVertical className="h-4 w-4 text-ink-muted shrink-0" />
                        <div className="min-w-0 flex-1">
                          <div className="text-sm font-medium text-ink-primary truncate">{item.title}</div>
                          <div className="text-[11px] font-mono text-ink-muted truncate">{item.domain} {item.url ? `· ${item.url}` : ''}</div>
                        </div>
                        <Select
                          aria-label={`Move ${item.title} to collection`}
                          value=""
                          onChange={(e) => {
                            if (e.target.value) transferResource(item.id, e.target.value, 'move');
                          }}
                          className="h-7 text-[11px]"
                        >
                          <option value="">Move to...</option>
                          {collections.filter((c) => c.id !== active.id).map((c) => (
                            <option key={c.id} value={c.id}>{c.name}</option>
                          ))}
                        </Select>
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}
          </section>
        </div>
      )}

      <Dialog open={createOpen} onClose={() => setCreateOpen(false)} title="Create Collection">
        <form onSubmit={handleCreate} className="space-y-3">
          <div>
            <label className="block text-xs font-medium text-ink-secondary mb-1">Name</label>
            <Input required value={cName} onChange={(e) => setCName(e.target.value)} placeholder="API Reference" />
          </div>
          <div>
            <label className="block text-xs font-medium text-ink-secondary mb-1">Parent Collection (optional)</label>
            <Select value={cParent} onChange={(e) => setCParent(e.target.value)} className="w-full">
              <option value="">Top-level collection</option>
              {collections.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </Select>
          </div>
          <div>
            <label className="block text-xs font-medium text-ink-secondary mb-1">Description</label>
            <Textarea rows={2} value={cDesc} onChange={(e) => setCDesc(e.target.value)} />
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setCreateOpen(false)}>Cancel</Button>
            <Button type="submit" variant="primary">Create</Button>
          </div>
        </form>
      </Dialog>

      <Dialog open={mergeOpen} onClose={() => setMergeOpen(false)} title="Merge Two Collections">
        <form onSubmit={handleMerge} className="space-y-3">
          <p className="text-xs text-ink-secondary">Moves all unique resources from the source collection into the destination and removes the empty source.</p>
          <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2">
            <Select value={mergeSrc} onChange={(e) => setMergeSrc(e.target.value)} required>
              <option value="">Source...</option>
              {collections.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </Select>
            <ArrowRight className="h-4 w-4 text-ink-muted" />
            <Select value={mergeDst} onChange={(e) => setMergeDst(e.target.value)} required>
              <option value="">Target...</option>
              {collections.filter((c) => c.id !== mergeSrc).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </Select>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setMergeOpen(false)}>Cancel</Button>
            <Button type="submit" variant="primary">Merge Collections</Button>
          </div>
        </form>
      </Dialog>

      <ConfirmDialog
        open={deleteId !== null}
        title="Delete Collection?"
        message="The collection folder will be deleted. Your saved resources will remain safely in the Knowledge Vault."
        confirmLabel="Delete Collection"
        onConfirm={handleDelete}
        onCancel={() => setDeleteId(null)}
      />
    </div>
  );
}
