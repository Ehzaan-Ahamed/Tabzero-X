import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { useNavigate } from 'react-router-dom';
import {
  Search,
  LayoutDashboard,
  Globe,
  FlaskConical,
  Database,
  History,
  BookOpen,
  FolderTree,
  Users,
  BarChart3,
  Plug,
  GitBranch,
  Code2,
  Settings,
  Plus,
} from 'lucide-react';
import { apiRequest } from '../../lib/api';
import { KnowledgeResourceItem } from '../../types';
import { Kbd } from '../ui/Primitives';

const NAV_COMMANDS = [
  { label: 'Personal Workspace', path: '/app', shortcut: 'G W', icon: LayoutDashboard },
  { label: 'Browser Intelligence', path: '/app/browser', shortcut: 'G B', icon: Globe },
  { label: 'Research Workspace', path: '/app/research', shortcut: 'G R', icon: FlaskConical },
  { label: 'Knowledge Vault', path: '/app/vault', shortcut: 'G V', icon: Database },
  { label: 'Session Manager', path: '/app/sessions', shortcut: 'G S', icon: History },
  { label: 'Reading Studio', path: '/app/reading', shortcut: 'G D', icon: BookOpen },
  { label: 'Collections', path: '/app/collections', shortcut: 'G C', icon: FolderTree },
  { label: 'Team Workspace', path: '/app/team', shortcut: 'G T', icon: Users },
  { label: 'Productivity Analytics', path: '/app/analytics', shortcut: '', icon: BarChart3 },
  { label: 'Integration Center', path: '/app/integrations', shortcut: '', icon: Plug },
  { label: 'Automation Studio', path: '/app/automations', shortcut: '', icon: GitBranch },
  { label: 'Developer API Portal', path: '/app/developer', shortcut: '', icon: Code2 },
  { label: 'Organization Admin', path: '/app/admin', shortcut: '', icon: Settings },
];

export function CommandPalette({
  open,
  onClose,
  onQuickCapture,
}: {
  open: boolean;
  onClose: () => void;
  onQuickCapture: () => void;
}) {
  const navigate = useNavigate();
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<KnowledgeResourceItem[]>([]);

  useEffect(() => {
    if (!open) {
      setQuery('');
      setResults([]);
      return;
    }
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, onClose]);

  useEffect(() => {
    if (!open || query.trim().length < 2) {
      setResults([]);
      return;
    }
    const id = window.setTimeout(() => {
      apiRequest<{ items: KnowledgeResourceItem[] }>(`/resources?q=${encodeURIComponent(query.trim())}&limit=5`)
        .then((d) => setResults(d.items || []))
        .catch(() => setResults([]));
    }, 180);
    return () => window.clearTimeout(id);
  }, [open, query]);

  const filteredNav = NAV_COMMANDS.filter((c) => c.label.toLowerCase().includes(query.trim().toLowerCase()));

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.14 }}
          className="fixed inset-0 z-[70] flex items-start justify-center pt-[12vh] bg-black/45 backdrop-blur-sm px-4"
          onClick={onClose}
          role="dialog"
          aria-modal="true"
          aria-label="Command palette"
        >
          <motion.div
            initial={{ opacity: 0, y: -14, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -10, scale: 0.98 }}
            transition={{ duration: 0.18, ease: [0.25, 1, 0.5, 1] }}
            className="w-full max-w-xl surface-card rounded-xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
        <div className="flex items-center gap-2.5 px-4 py-3 border-b border-line-subtle">
          <Search className="h-4 w-4 text-ink-muted shrink-0" />
          <input
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Jump to module, run action, or search vault..."
            className="w-full bg-transparent text-sm text-ink-primary placeholder:text-ink-muted focus:outline-none"
          />
          <Kbd>ESC</Kbd>
        </div>

        <div className="max-h-[58vh] overflow-y-auto p-2 space-y-2">
          <div>
            <div className="px-2 py-1 text-[10px] font-mono uppercase tracking-wider text-ink-muted">Actions</div>
            <button
              onClick={() => {
                onClose();
                onQuickCapture();
              }}
              className="w-full flex items-center justify-between px-2.5 py-2 rounded text-sm text-ink-primary hover:bg-cobalt-tint hover:text-cobalt"
            >
              <span className="flex items-center gap-2.5">
                <Plus className="h-4 w-4" />
                Quick Capture Resource / URL
              </span>
              <Kbd>C</Kbd>
            </button>
          </div>

          {results.length > 0 && (
            <div>
              <div className="px-2 py-1 text-[10px] font-mono uppercase tracking-wider text-ink-muted">Vault Matches</div>
              {results.map((r) => (
                <button
                  key={r.id}
                  onClick={() => {
                    navigate(`/app/vault?q=${encodeURIComponent(r.title)}`);
                    onClose();
                  }}
                  className="w-full flex flex-col items-start px-2.5 py-2 rounded hover:bg-hoverwash text-left"
                >
                  <span className="text-sm font-medium text-ink-primary truncate w-full">{r.title}</span>
                  <span className="text-[11px] font-mono text-ink-muted truncate w-full">
                    {r.domain} {r.match_reasons?.[0] ? `— ${r.match_reasons[0]}` : ''}
                  </span>
                </button>
              ))}
            </div>
          )}

          <div>
            <div className="px-2 py-1 text-[10px] font-mono uppercase tracking-wider text-ink-muted">Navigate</div>
            {filteredNav.map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.path}
                  onClick={() => {
                    navigate(item.path);
                    onClose();
                  }}
                  className="w-full flex items-center justify-between px-2.5 py-2 rounded text-sm text-ink-primary hover:bg-hoverwash"
                >
                  <span className="flex items-center gap-2.5">
                    <Icon className="h-4 w-4 text-ink-secondary" />
                    {item.label}
                  </span>
                  {item.shortcut && <Kbd>{item.shortcut}</Kbd>}
                </button>
              );
            })}
          </div>
        </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
