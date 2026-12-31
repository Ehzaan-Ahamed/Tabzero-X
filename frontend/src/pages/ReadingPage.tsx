import React, { useCallback, useEffect, useState } from 'react';
import { BookOpen, CheckCircle2, ExternalLink, Pause, Play, RotateCcw } from 'lucide-react';
import { apiRequest } from '../lib/api';
import { useToast } from '../contexts/ToastContext';
import { Badge, Button, EmptyState, Textarea } from '../components/ui/Primitives';

interface QueueItem {
  id: string;
  title: string;
  url: string;
  domain: string;
  description: string;
  content_text: string;
  reading_status: 'unread' | 'in_progress' | 'completed';
  reading_progress_pct: number;
  reading_time_minutes: number;
  tags: string[];
}

interface ReadingQueueResponse {
  counts: { all: number; unread: number; in_progress: number; completed: number };
  total_minutes_logged: number;
  items: QueueItem[];
}

const THEMES = {
  paper: { bg: '#F7F4EE', text: '#1A1D1F', border: 'rgba(24,28,32,0.12)', label: 'Rag Paper' },
  sepia: { bg: '#ECE4D3', text: '#2B241A', border: 'rgba(60,45,25,0.15)', label: 'Warm Sand' },
  night: { bg: '#161B1C', text: '#F2EEE6', border: 'rgba(242,238,230,0.12)', label: 'Slate' },
};

export function ReadingPage() {
  const { push } = useToast();
  const [filter, setFilter] = useState<'all' | 'unread' | 'in_progress' | 'completed'>('all');
  const [queue, setQueue] = useState<ReadingQueueResponse | null>(null);
  const [activeId, setActiveId] = useState<string | null>(null);

  const [theme, setTheme] = useState<keyof typeof THEMES>('paper');
  const [fontSize, setFontSize] = useState(17);
  const [progress, setProgress] = useState(0);
  const [readingNote, setReadingNote] = useState('');

  // Manual reading timer
  const [timerRunning, setTimerRunning] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);

  const load = useCallback(() => {
    const sp = filter === 'all' ? '' : `?status=${filter}`;
    apiRequest<ReadingQueueResponse>(`/reading/queue${sp}`)
      .then((res) => {
        setQueue(res);
        if (res.items.length > 0 && (!activeId || !res.items.some((x) => x.id === activeId))) {
          setActiveId(res.items[0].id);
        }
      })
      .catch((err) => push(err instanceof Error ? err.message : 'Failed to load queue', 'err'));
  }, [filter, activeId, push]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    if (!timerRunning) return;
    const id = window.setInterval(() => setElapsedSec((s) => s + 1), 1000);
    return () => window.clearInterval(id);
  }, [timerRunning]);

  const active = queue?.items.find((x) => x.id === activeId) || null;

  useEffect(() => {
    if (active) {
      setProgress(active.reading_progress_pct);
      setElapsedSec(0);
      setTimerRunning(false);
    }
  }, [active?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  async function saveReadingLog(statusAfter: 'unread' | 'in_progress' | 'completed', explicitMinutes?: number) {
    if (!active) return;
    const mins = explicitMinutes !== undefined ? explicitMinutes : Math.max(1, Math.round(elapsedSec / 60));
    await apiRequest(`/reading/${active.id}/log`, {
      method: 'POST',
      body: JSON.stringify({
        minutes_logged: timerRunning || elapsedSec > 0 ? mins : 0,
        progress_pct: statusAfter === 'completed' ? 100 : progress,
        status_after: statusAfter,
        note: readingNote.trim(),
      }),
    });
    setTimerRunning(false);
    setElapsedSec(0);
    setReadingNote('');
    push(`Reading status updated to '${statusAfter.replace('_', ' ')}'.`, 'ok');
    load();
  }

  const mm = String(Math.floor(elapsedSec / 60)).padStart(2, '0');
  const ss = String(elapsedSec % 60).padStart(2, '0');
  const t = THEMES[theme];

  return (
    <div className="h-[calc(100vh-160px)] min-h-[520px] max-w-[1440px] mx-auto px-4 sm:px-6 flex flex-col">
      <div className="flex-1 min-h-0 grid lg:grid-cols-12 overflow-hidden surface-card rounded-[26px]">
      {/* Narrow Queue Sidebar */}
      <aside className="lg:col-span-3 bg-recessed/60 border-r border-line-subtle flex flex-col min-h-0">
        <div className="p-3 border-b border-line-subtle space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-mono uppercase tracking-wider text-ink-muted">Reading Queue</span>
            <span className="text-[11px] font-mono text-ink-secondary tabular-nums">{queue?.total_minutes_logged ?? 0}m logged</span>
          </div>
          <div className="grid grid-cols-4 gap-1 text-[11px]">
            {(['all', 'unread', 'in_progress', 'completed'] as const).map((st) => (
              <button
                key={st}
                onClick={() => setFilter(st)}
                className={`py-1 rounded font-medium capitalize transition-colors ${
                  filter === st ? 'bg-surface text-cobalt border border-line-subtle' : 'text-ink-secondary hover:bg-hoverwash'
                }`}
              >
                {st === 'in_progress' ? 'Active' : st}
              </button>
            ))}
          </div>
        </div>

        <div className="flex-1 overflow-y-auto divide-y divide-line-subtle">
          {queue?.items.map((item) => (
            <button
              key={item.id}
              onClick={() => setActiveId(item.id)}
              className={`w-full text-left px-3.5 py-3 transition-colors ${
                activeId === item.id ? 'bg-surface border-l-2 border-l-cobalt' : 'hover:bg-hoverwash'
              }`}
            >
              <div className="text-xs font-medium text-ink-primary line-clamp-2">{item.title}</div>
              <div className="flex items-center justify-between text-[10px] font-mono text-ink-muted mt-1.5 tabular-nums">
                <span className="truncate">{item.domain}</span>
                <span>{item.reading_progress_pct}%</span>
              </div>
            </button>
          ))}
        </div>
      </aside>

      {/* Distraction-Free Serif Reading Desk */}
      <section
        className="lg:col-span-9 flex flex-col min-h-0 transition-colors"
        style={{ backgroundColor: t.bg, color: t.text }}
      >
        {/* Minimal Reader Toolbar */}
        <div
          className="px-5 py-2 flex flex-wrap items-center justify-between gap-2 text-xs shrink-0"
          style={{ borderBottom: `1px solid ${t.border}` }}
        >
          <div className="flex items-center gap-2 font-mono">
            {(Object.keys(THEMES) as (keyof typeof THEMES)[]).map((k) => (
              <button
                key={k}
                onClick={() => setTheme(k)}
                className={`px-2 py-0.5 rounded border ${theme === k ? 'border-cobalt text-cobalt font-semibold' : 'opacity-65 border-transparent'}`}
              >
                {THEMES[k].label}
              </button>
            ))}
            <span className="opacity-40">|</span>
            <button onClick={() => setFontSize((s) => Math.max(14, s - 1))} className="px-1.5 hover:opacity-100 opacity-75">A-</button>
            <span className="tabular-nums opacity-75">{fontSize}px</span>
            <button onClick={() => setFontSize((s) => Math.min(24, s + 1))} className="px-1.5 hover:opacity-100 opacity-75">A+</button>
          </div>

          <div className="flex items-center gap-2 font-mono">
            <span className="tabular-nums">{mm}:{ss}</span>
            <button
              onClick={() => setTimerRunning((v) => !v)}
              className="p-1 rounded border hover:opacity-80"
              style={{ borderColor: t.border }}
              aria-label={timerRunning ? 'Pause timer' : 'Start reading timer'}
            >
              {timerRunning ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
            </button>
            <button
              onClick={() => { setTimerRunning(false); setElapsedSec(0); }}
              className="p-1 rounded border hover:opacity-80"
              style={{ borderColor: t.border }}
              aria-label="Reset timer"
            >
              <RotateCcw className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto px-6 py-10">
          {!active ? (
            <div className="max-w-lg mx-auto">
              <EmptyState
                icon={<BookOpen className="h-5 w-5" />}
                title="Reading desk is clear"
                description="Capture articles or notes into the Knowledge Vault to read and annotate them here without distractions."
              />
            </div>
          ) : (
            <article className="max-w-[68ch] mx-auto space-y-6">
              <header className="space-y-2 pb-4" style={{ borderBottom: `1px solid ${t.border}` }}>
                <div className="flex flex-wrap items-center gap-2 text-xs font-mono opacity-75">
                  <span>{active.domain}</span>
                  <span>·</span>
                  <span>{active.reading_time_minutes} min total logged</span>
                </div>
                <h1 className="font-serif text-3xl sm:text-4xl leading-tight">{active.title}</h1>
                {active.url && (
                  <a href={active.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-xs font-mono text-cobalt hover:underline">
                    Open original source <ExternalLink className="h-3 w-3" />
                  </a>
                )}
              </header>

              <div className="font-serif leading-[1.78] whitespace-pre-wrap space-y-4" style={{ fontSize }}>
                {active.description && <p className="opacity-85 italic">{active.description}</p>}
                <p>
                  {active.content_text ||
                    'No full article body is stored locally for this URL. Open the original source above to read it, then track your progress and record key notes below.'}
                </p>
              </div>

              {/* Manual Progress & Margin Notes */}
              <div className="pt-6 space-y-4 text-ink-primary" style={{ borderTop: `1px solid ${t.border}` }}>
                <div className="flex items-center gap-4">
                  <label className="text-xs font-mono opacity-75 whitespace-nowrap" style={{ color: t.text }}>
                    Progress: {progress}%
                  </label>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    step={5}
                    value={progress}
                    onChange={(e) => setProgress(Number(e.target.value))}
                    className="flex-1 accent-cobalt"
                  />
                </div>
                <Textarea
                  rows={2}
                  value={readingNote}
                  onChange={(e) => setReadingNote(e.target.value)}
                  placeholder="Optional session note or takeaway..."
                />
                <div className="flex flex-wrap items-center gap-2">
                  <Button size="sm" variant="secondary" onClick={() => saveReadingLog('in_progress')}>
                    Save Progress &amp; Time
                  </Button>
                  <Button size="sm" variant="primary" onClick={() => saveReadingLog('completed')}>
                    <CheckCircle2 className="h-3.5 w-3.5" /> Mark Completed
                  </Button>
                  <Badge tone="muted" className="ml-auto">Status: {active.reading_status}</Badge>
                </div>
              </div>
            </article>
          )}
        </div>
      </section>
      </div>
    </div>
  );
}
