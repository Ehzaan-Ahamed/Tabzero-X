import React, { useCallback, useEffect, useState } from 'react';
import {
  Download,
  ExternalLink,
  FlaskConical,
  FolderPlus,
  Plus,
  Trash2,
} from 'lucide-react';
import { apiRequest, downloadWithAuth } from '../lib/api';
import { formatRelativeTime } from '../lib/urlUtils';
import { useToast } from '../contexts/ToastContext';
import { Badge, Button, Dialog, EmptyState, Input, Select, Textarea } from '../components/ui/Primitives';

interface ProjectSummary {
  id: string;
  name: string;
  description: string;
  objective: string;
  status: string;
  source_count: number;
  note_count: number;
}

interface ProjectDetail {
  id: string;
  name: string;
  description: string;
  objective: string;
  status: string;
  folders: { id: string; name: string }[];
  sources: {
    link_id: string;
    folder_id: string | null;
    source_role: string;
    resource: {
      id: string;
      title: string;
      url: string;
      domain: string;
      description: string;
      reading_status: string;
      tags: string[];
      annotations: { id: string; passage_text: string; note: string }[];
    };
  }[];
  notes: { id: string; title: string; content: string; resource_id: string | null; updated_at: string }[];
}

export function ResearchPage() {
  const { push } = useToast();
  const [projects, setProjects] = useState<ProjectSummary[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [detail, setDetail] = useState<ProjectDetail | null>(null);
  const [activeFolder, setActiveFolder] = useState<string>('');

  const [createOpen, setCreateOpen] = useState(false);
  const [pName, setPName] = useState('');
  const [pDesc, setPDesc] = useState('');
  const [pObj, setPObj] = useState('');

  const [sourceOpen, setSourceOpen] = useState(false);
  const [sTitle, setSTitle] = useState('');
  const [sUrl, setSUrl] = useState('');
  const [sRole, setSRole] = useState('reference');

  const [folderName, setFolderName] = useState('');
  const [noteTitle, setNoteTitle] = useState('');
  const [noteContent, setNoteContent] = useState('');

  const loadProjects = useCallback(() => {
    apiRequest<ProjectSummary[]>('/research/projects')
      .then((list) => {
        setProjects(list);
        if (list.length > 0 && !activeId) setActiveId(list[0].id);
      })
      .catch((err) => push(err instanceof Error ? err.message : 'Failed to load projects', 'err'));
  }, [activeId, push]);

  const loadDetail = useCallback(
    (id: string) => {
      apiRequest<ProjectDetail>(`/research/projects/${id}`)
        .then(setDetail)
        .catch((err) => push(err instanceof Error ? err.message : 'Failed to load project', 'err'));
    },
    [push]
  );

  useEffect(() => {
    loadProjects();
  }, [loadProjects]);

  useEffect(() => {
    if (activeId) loadDetail(activeId);
  }, [activeId, loadDetail]);

  async function handleCreateProject(e: React.FormEvent) {
    e.preventDefault();
    const created = await apiRequest<ProjectSummary>('/research/projects', {
      method: 'POST',
      body: JSON.stringify({ name: pName.trim(), description: pDesc.trim(), objective: pObj.trim() }),
    });
    push('Research project created.', 'ok');
    setPName('');
    setPDesc('');
    setPObj('');
    setCreateOpen(false);
    setActiveId(created.id);
    loadProjects();
  }

  async function handleAddFolder(e: React.FormEvent) {
    e.preventDefault();
    if (!detail || !folderName.trim()) return;
    await apiRequest(`/research/projects/${detail.id}/folders`, {
      method: 'POST',
      body: JSON.stringify({ name: folderName.trim() }),
    });
    setFolderName('');
    loadDetail(detail.id);
  }

  async function handleAddSource(e: React.FormEvent) {
    e.preventDefault();
    if (!detail || !sUrl.trim()) return;
    await apiRequest(`/research/projects/${detail.id}/sources`, {
      method: 'POST',
      body: JSON.stringify({
        title: sTitle.trim() || undefined,
        url: sUrl.trim(),
        folder_id: activeFolder || undefined,
        source_role: sRole,
      }),
    });
    setSTitle('');
    setSUrl('');
    setSourceOpen(false);
    push('Source attached to project.', 'ok');
    loadDetail(detail.id);
    loadProjects();
  }

  async function handleAddNote(e: React.FormEvent) {
    e.preventDefault();
    if (!detail || !noteContent.trim()) return;
    await apiRequest(`/research/projects/${detail.id}/notes`, {
      method: 'POST',
      body: JSON.stringify({ title: noteTitle.trim(), content: noteContent.trim() }),
    });
    setNoteTitle('');
    setNoteContent('');
    push('Research note saved.', 'ok');
    loadDetail(detail.id);
    loadProjects();
  }

  async function handleDetach(resId: string) {
    if (!detail) return;
    await apiRequest(`/research/projects/${detail.id}/sources/${resId}`, { method: 'DELETE' });
    loadDetail(detail.id);
    loadProjects();
  }

  const visibleSources = detail?.sources.filter((s) => (activeFolder ? s.folder_id === activeFolder : true)) || [];

  return (
    <div className="h-[calc(100vh-160px)] min-h-[520px] max-w-[1440px] mx-auto px-4 sm:px-6 flex flex-col">
      <div className="flex-1 min-h-0 flex flex-col surface-card rounded-[26px] overflow-hidden">
      {/* Studio Project Selector Bar */}
      <div className="bg-surface border-b border-line-subtle px-5 py-2.5 flex flex-wrap items-center justify-between gap-3 shrink-0">
        <div className="flex flex-wrap items-center gap-2">
          <FlaskConical className="h-4 w-4 text-cobalt" />
          <Select
            value={activeId || ''}
            onChange={(e) => {
              setActiveId(e.target.value);
              setActiveFolder('');
            }}
            className="h-8 text-xs font-medium min-w-[220px]"
          >
            {projects.length === 0 && <option value="">No research projects</option>}
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name} ({p.source_count} sources)
              </option>
            ))}
          </Select>
          {detail && <Badge tone={detail.status === 'active' ? 'cobalt' : 'muted'}>{detail.status}</Badge>}
        </div>

        <div className="flex items-center gap-2">
          {detail && (
            <>
              <Button size="sm" variant="secondary" onClick={() => setSourceOpen(true)}>
                <Plus className="h-3.5 w-3.5" /> Add Source
              </Button>
              <Button
                size="sm"
                variant="secondary"
                onClick={() => downloadWithAuth(`/research/projects/${detail.id}/export`, `${detail.name}.md`)}
              >
                <Download className="h-3.5 w-3.5" /> Export Dossier (.md)
              </Button>
            </>
          )}
          <Button size="sm" variant="primary" onClick={() => setCreateOpen(true)}>
            New Project
          </Button>
        </div>
      </div>

      {!detail ? (
        <div className="p-8">
          <EmptyState
            icon={<FlaskConical className="h-5 w-5" />}
            title="Start a research project"
            description="Group sources, citations, folders, passage excerpts, and synthesis notes together in one dedicated studio canvas."
            action={<Button variant="primary" size="sm" onClick={() => setCreateOpen(true)}>Create Research Project</Button>}
          />
        </div>
      ) : (
        <div className="flex-1 min-h-0 grid lg:grid-cols-12 divide-y lg:divide-y-0 lg:divide-x divide-line-subtle overflow-hidden">
          {/* Left Rail: Project Context & Folders */}
          <aside className="lg:col-span-3 bg-recessed/50 p-4 overflow-y-auto space-y-5">
            <div className="space-y-1.5">
              <h2 className="font-serif text-xl text-ink-primary">{detail.name}</h2>
              {detail.description && <p className="text-xs text-ink-secondary leading-relaxed">{detail.description}</p>}
              {detail.objective && (
                <div className="mt-2 p-2.5 bg-surface border border-line-subtle rounded text-xs">
                  <div className="text-[10px] font-mono uppercase text-ink-muted mb-0.5">Objective</div>
                  <p className="text-ink-primary">{detail.objective}</p>
                </div>
              )}
            </div>

            <div className="space-y-2">
              <div className="text-[10px] font-mono uppercase tracking-wider text-ink-muted">Folders</div>
              <button
                onClick={() => setActiveFolder('')}
                className={`w-full flex justify-between px-2.5 py-1.5 rounded text-xs ${!activeFolder ? 'bg-surface border border-line-subtle font-medium text-cobalt' : 'text-ink-secondary hover:bg-hoverwash'}`}
              >
                <span>All Sources</span>
                <span className="font-mono tabular-nums">{detail.sources.length}</span>
              </button>
              {detail.folders.map((f) => (
                <button
                  key={f.id}
                  onClick={() => setActiveFolder(f.id)}
                  className={`w-full flex justify-between px-2.5 py-1.5 rounded text-xs ${activeFolder === f.id ? 'bg-surface border border-line-subtle font-medium text-cobalt' : 'text-ink-secondary hover:bg-hoverwash'}`}
                >
                  <span className="truncate">{f.name}</span>
                  <span className="font-mono tabular-nums">{detail.sources.filter((s) => s.folder_id === f.id).length}</span>
                </button>
              ))}
              <form onSubmit={handleAddFolder} className="flex gap-1 pt-1">
                <Input value={folderName} onChange={(e) => setFolderName(e.target.value)} placeholder="New folder..." className="h-7 text-xs" />
                <Button type="submit" size="xs" variant="secondary" aria-label="Add folder">
                  <FolderPlus className="h-3.5 w-3.5" />
                </Button>
              </form>
            </div>
          </aside>

          {/* Center Canvas: Sources & Excerpts */}
          <section className="lg:col-span-5 bg-canvas p-4 overflow-y-auto space-y-3">
            <div className="text-[10px] font-mono uppercase tracking-wider text-ink-muted">
              Sources ({visibleSources.length})
            </div>
            {visibleSources.length === 0 ? (
              <div className="text-xs text-ink-muted border border-dashed border-line-strong rounded p-6 text-center">
                No sources in this folder yet. Click <strong>Add Source</strong> to attach a URL.
              </div>
            ) : (
              visibleSources.map((s) => (
                <div key={s.link_id} className="bg-surface border border-line-subtle rounded-md p-3.5 space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-medium text-ink-primary">{s.resource.title}</span>
                        {s.resource.url && (
                          <a href={s.resource.url} target="_blank" rel="noreferrer" className="text-ink-muted hover:text-cobalt shrink-0" aria-label="Open source">
                            <ExternalLink className="h-3.5 w-3.5" />
                          </a>
                        )}
                      </div>
                      <div className="text-[11px] font-mono text-ink-muted truncate">{s.resource.domain}</div>
                    </div>
                    <button onClick={() => handleDetach(s.resource.id)} className="text-ink-muted hover:text-signal-err p-1" aria-label="Remove source">
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <Badge tone="cobalt">{s.source_role}</Badge>
                    <Badge tone={s.resource.reading_status === 'completed' ? 'ok' : s.resource.reading_status === 'in_progress' ? 'warn' : 'muted'}>
                      {s.resource.reading_status.replace('_', ' ')}
                    </Badge>
                    {s.resource.tags.map((t) => (
                      <span key={t} className="text-[10px] font-mono px-1.5 py-0.5 bg-recessed rounded text-ink-secondary">#{t}</span>
                    ))}
                  </div>

                  {s.resource.annotations.length > 0 && (
                    <div className="space-y-1.5 pt-1">
                      {s.resource.annotations.map((a) => (
                        <blockquote key={a.id} className="border-l-2 border-signal-warn bg-signal-warnTint/30 px-2.5 py-1.5 text-[11px] text-ink-primary">
                          <span className="italic">&ldquo;{a.passage_text}&rdquo;</span>
                        </blockquote>
                      ))}
                    </div>
                  )}
                </div>
              ))
            )}
          </section>

          {/* Right Pane: Working Synthesis Notes */}
          <aside className="lg:col-span-4 bg-surface p-4 overflow-y-auto space-y-4">
            <div className="text-[10px] font-mono uppercase tracking-wider text-ink-muted">
              Research Notes ({detail.notes.length})
            </div>
            <form onSubmit={handleAddNote} className="space-y-2 border border-line-subtle bg-canvas rounded-md p-3">
              <Input value={noteTitle} onChange={(e) => setNoteTitle(e.target.value)} placeholder="Note heading (optional)" className="h-8 text-xs" />
              <Textarea rows={4} required value={noteContent} onChange={(e) => setNoteContent(e.target.value)} placeholder="Record findings, hypotheses, trade-offs, or decisions..." className="text-xs" />
              <div className="flex justify-end">
                <Button type="submit" size="xs" variant="primary">Save Note</Button>
              </div>
            </form>

            <div className="space-y-2.5">
              {detail.notes.map((n) => (
                <div key={n.id} className="border border-line-subtle rounded-md p-3.5 space-y-1.5">
                  {n.title && <h4 className="text-xs font-semibold text-ink-primary">{n.title}</h4>}
                  <p className="text-xs text-ink-secondary leading-relaxed whitespace-pre-wrap">{n.content}</p>
                  <div className="text-[10px] font-mono text-ink-muted">{formatRelativeTime(n.updated_at)}</div>
                </div>
              ))}
            </div>
          </aside>
        </div>
      )}

      <Dialog open={createOpen} onClose={() => setCreateOpen(false)} title="Create Research Project">
        <form onSubmit={handleCreateProject} className="space-y-3">
          <div>
            <label className="block text-xs font-medium text-ink-secondary mb-1">Project Name</label>
            <Input required value={pName} onChange={(e) => setPName(e.target.value)} placeholder="Database Indexing Comparison" />
          </div>
          <div>
            <label className="block text-xs font-medium text-ink-secondary mb-1">Description</label>
            <Textarea rows={2} value={pDesc} onChange={(e) => setPDesc(e.target.value)} />
          </div>
          <div>
            <label className="block text-xs font-medium text-ink-secondary mb-1">Research Objective</label>
            <Input value={pObj} onChange={(e) => setPObj(e.target.value)} placeholder="What question should this project answer?" />
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setCreateOpen(false)}>Cancel</Button>
            <Button type="submit" variant="primary">Create Project</Button>
          </div>
        </form>
      </Dialog>

      <Dialog open={sourceOpen} onClose={() => setSourceOpen(false)} title="Attach Research Source">
        <form onSubmit={handleAddSource} className="space-y-3">
          <div>
            <label className="block text-xs font-medium text-ink-secondary mb-1">URL</label>
            <Input required value={sUrl} onChange={(e) => setSUrl(e.target.value)} placeholder="https://arxiv.org/abs/..." />
          </div>
          <div>
            <label className="block text-xs font-medium text-ink-secondary mb-1">Title</label>
            <Input value={sTitle} onChange={(e) => setSTitle(e.target.value)} placeholder="Source title" />
          </div>
          <div>
            <label className="block text-xs font-medium text-ink-secondary mb-1">Source Role</label>
            <Select value={sRole} onChange={(e) => setSRole(e.target.value)} className="w-full">
              <option value="primary">Primary Source</option>
              <option value="reference">Reference</option>
              <option value="evidence">Evidence / Benchmark</option>
              <option value="citation">Citation</option>
            </Select>
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setSourceOpen(false)}>Cancel</Button>
            <Button type="submit" variant="primary">Attach Source</Button>
          </div>
        </form>
      </Dialog>
      </div>
    </div>
  );
}
