import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { NavLink, useLocation, useNavigate, useOutlet } from 'react-router-dom';
import {
  LayoutGrid,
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
  Search,
  Plus,
  LogOut,
  Grid,
  Keyboard,
  ShieldCheck,
  Sun,
  Moon,
  X,
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useTheme } from '../../contexts/ThemeContext';
import { CommandPalette } from './CommandPalette';
import { QuickCaptureModal } from '../domain/QuickCaptureModal';
import { Dialog, Kbd } from '../ui/Primitives';

const DOCK_ITEMS = [
  { to: '/app', label: 'Desk', icon: LayoutGrid, color: '#B84A27', end: true },
  { to: '/app/browser', label: 'Browser', icon: Globe, color: '#2754A8' },
  { to: '/app/sessions', label: 'Sessions', icon: History, color: '#1B6B53' },
  { to: '/app/research', label: 'Research', icon: FlaskConical, color: '#A87822' },
  { to: '/app/vault', label: 'Vault', icon: Database, color: '#1E4F59' },
  { to: '/app/collections', label: 'Collections', icon: FolderTree, color: '#6E2C42' },
  { to: '/app/reading', label: 'Reader', icon: BookOpen, color: '#3F6258' },
];

const PLATFORM_APPS = [
  { to: '/app/team', label: 'Team Hub', desc: 'Organizations, invites & RBAC', icon: Users, color: '#2754A8', swatch: 'swatch-sky' },
  { to: '/app/automations', label: 'Rules Engine', desc: 'Deterministic WHEN / IF / THEN', icon: GitBranch, color: '#1B6B53', swatch: 'swatch-mint' },
  { to: '/app/analytics', label: 'Analytics', desc: 'Event-derived workspace reports', icon: BarChart3, color: '#B84A27', swatch: 'swatch-apricot' },
  { to: '/app/integrations', label: 'Integrations', desc: 'Official API connector registry', icon: Plug, color: '#A87822', swatch: 'swatch-butter' },
  { to: '/app/developer', label: 'Developer API', desc: 'API keys, webhooks & console', icon: Code2, color: '#1E4F59', swatch: 'swatch-teal' },
  { to: '/app/admin', label: 'Admin & Audit', desc: 'Security, profile & data export', icon: Settings, color: '#6E2C42', swatch: 'swatch-berry' },
];

const ALL_ROUTE_ORDER = [
  '/app',
  '/app/browser',
  '/app/sessions',
  '/app/research',
  '/app/vault',
  '/app/collections',
  '/app/reading',
  '/app/team',
  '/app/automations',
  '/app/analytics',
  '/app/integrations',
  '/app/developer',
  '/app/admin',
];

const ROUTE_META: Record<string, { title: string; color: string }> = Object.fromEntries([
  ...DOCK_ITEMS.map((d) => [d.to, { title: d.label, color: d.color }]),
  ...PLATFORM_APPS.map((d) => [d.to, { title: d.label, color: d.color }]),
]);

export function BrandMark({ compact = false }: { compact?: boolean }) {
  return (
    <span className="inline-flex items-center gap-2.5 select-none">
      <span
        className="h-7 w-7 rounded-md flex items-center justify-center"
        style={{ backgroundColor: '#173B35' }}
      >
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <path d="M5 7.5H19M5 12H13" stroke="#F7F4EE" strokeWidth="2.1" strokeLinecap="round" />
          <path d="M14.5 18.5L19 14M19 18.5L14.5 14" stroke="#D97A54" strokeWidth="2.1" strokeLinecap="round" />
          <rect x="5" y="15.5" width="5" height="2" rx="0.5" fill="#7ABEA5" />
        </svg>
      </span>
      {!compact && (
        <span className="font-display font-semibold text-[17px] tracking-tight text-ink-primary">
          Tabzero <span className="font-mono text-[11px] font-medium tracking-[0.14em] text-cobalt uppercase">X</span>
        </span>
      )}
    </span>
  );
}

const pageVariants = {
  enter: (dir: number) => ({
    opacity: 0,
    x: dir >= 0 ? 32 : -32,
  }),
  center: {
    opacity: 1,
    x: 0,
  },
  exit: (dir: number) => ({
    opacity: 0,
    x: dir >= 0 ? -24 : 24,
  }),
};

/** Smooth executive directional slide+fade transition across routes. */
function AnimatedRouteView({ direction }: { direction: number }) {
  const outlet = useOutlet();
  const location = useLocation();
  const [element, setElement] = useState(outlet);

  useEffect(() => {
    setElement(outlet);
  }, [location.pathname, outlet]);

  return (
    <AnimatePresence mode="wait" initial={false} custom={direction}>
      <motion.div
        key={location.pathname}
        custom={direction}
        variants={pageVariants}
        initial="enter"
        animate="center"
        exit="exit"
        transition={{ duration: 0.22, ease: [0.25, 1, 0.5, 1] }}
        className="w-full min-h-full"
      >
        {outlet ?? element}
      </motion.div>
    </AnimatePresence>
  );
}

export function AppShell() {
  const { user, workspaces, activeWorkspace, switchWorkspace, logout } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const location = useLocation();
  const navigate = useNavigate();

  const [appsOpen, setAppsOpen] = useState(false);
  const [userOpen, setUserOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [captureOpen, setCaptureOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [sweepKey, setSweepKey] = useState(0);
  const [direction, setDirection] = useState(1);
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(id);
  }, []);

  const prevIndexRef = useRef(Math.max(0, ALL_ROUTE_ORDER.indexOf(location.pathname)));
  const gChordRef = useRef(false);
  const userRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const nextIdx = ALL_ROUTE_ORDER.indexOf(location.pathname);
    if (nextIdx !== -1 && nextIdx !== prevIndexRef.current) {
      setDirection(nextIdx > prevIndexRef.current ? 1 : -1);
      prevIndexRef.current = nextIdx;
    }
    setSweepKey((k) => k + 1);
    setAppsOpen(false);
    setUserOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (userRef.current && !userRef.current.contains(e.target as Node)) setUserOpen(false);
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const inInput = target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName);

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPaletteOpen((v) => !v);
        return;
      }
      if (inInput) return;

      if (e.key === '?') {
        e.preventDefault();
        setShortcutsOpen(true);
        return;
      }
      if (e.key.toLowerCase() === 'c' && !e.ctrlKey && !e.metaKey) {
        e.preventDefault();
        setCaptureOpen(true);
        return;
      }
      if (e.key.toLowerCase() === 'g') {
        gChordRef.current = true;
        window.setTimeout(() => (gChordRef.current = false), 900);
        return;
      }
      if (gChordRef.current) {
        const map: Record<string, string> = {
          w: '/app',
          b: '/app/browser',
          r: '/app/research',
          v: '/app/vault',
          s: '/app/sessions',
          d: '/app/reading',
          c: '/app/collections',
          t: '/app/team',
        };
        const dest = map[e.key.toLowerCase()];
        if (dest) {
          e.preventDefault();
          navigate(dest);
          gChordRef.current = false;
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [navigate]);

  const currentMeta = ROUTE_META[location.pathname] || { title: 'Workspace', color: '#B84A27' };
  const isPlatformRoute = PLATFORM_APPS.some((p) => location.pathname.startsWith(p.to));
  const isOrgWs = activeWorkspace?.kind === 'organization';
  const initials = (user?.full_name || 'U')
    .split(' ')
    .map((p) => p[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  return (
    <div className="min-h-screen flex flex-col studio-backdrop text-ink-primary relative overflow-x-clip">
      {/* Hairline Color-Coded Transition Progress Sweep */}
      <div className="fixed top-0 inset-x-0 h-[3px] z-[80] pointer-events-none overflow-hidden">
        <div
          key={sweepKey}
          className="h-full w-full route-sweep"
          style={{ backgroundColor: currentMeta.color }}
        />
      </div>

      {/* Quiet Editorial Top Bar */}
      <header className="sticky top-0 z-30 bg-surface/95 backdrop-blur-md border-b border-line-subtle">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 h-13 py-2 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <NavLink to="/app" className="focus:outline-none shrink-0">
              <BrandMark />
            </NavLink>
            <span className="h-4 w-px bg-line-strong hidden sm:inline-block" />
            <div className="hidden sm:flex items-center overflow-hidden">
              <AnimatePresence mode="wait">
                <motion.span
                  key={location.pathname}
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -6 }}
                  transition={{ duration: 0.16 }}
                  className="inline-flex items-center gap-2 text-xs font-medium text-ink-secondary"
                >
                  <span
                    className="h-2 w-2 rounded-full"
                    style={{ backgroundColor: currentMeta.color }}
                  />
                  {currentMeta.title}
                </motion.span>
              </AnimatePresence>
            </div>
            <select
              aria-label="Active workspace"
              value={activeWorkspace?.id || ''}
              onChange={(e) => {
                switchWorkspace(e.target.value);
                window.location.reload();
              }}
              className={`hidden md:block h-7 text-xs font-medium rounded-md px-2.5 border focus:outline-none max-w-[170px] truncate cursor-pointer ${
                isOrgWs
                  ? 'bg-cobalt-tint text-cobalt border-cobalt/30'
                  : 'bg-recessed text-ink-primary border-line-subtle'
              }`}
            >
              {workspaces.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.kind === 'organization' ? 'ORG: ' : ''}
                  {w.name}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <div
              className="hidden xl:flex items-center gap-2 h-8 px-3 rounded-lg border border-line-subtle bg-recessed font-mono text-[11px] text-ink-primary tabular-nums"
              title={now.toLocaleString()}
            >
              <span className="h-1.5 w-1.5 rounded-full bg-signal-ok" />
              <span>{now.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}</span>
              <span className="text-ink-muted">·</span>
              <span className="font-semibold">
                {now.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
              </span>
            </div>

            <button
              onClick={() => setPaletteOpen(true)}
              className="hidden sm:flex items-center gap-2 h-8 px-3 rounded-lg border border-line-subtle bg-elevated hover:bg-hoverwash text-xs text-ink-muted hover:text-ink-primary transition-colors"
            >
              <Search className="h-3.5 w-3.5" />
              <span className="hidden lg:inline">Search</span>
              <Kbd>⌘K</Kbd>
            </button>

            <button
              onClick={toggleTheme}
              title={`Switch to ${theme === 'mineral' ? 'Mineral Slate Dark' : 'Warm Mineral Light'} theme`}
              aria-label="Toggle color theme"
              className="h-8 w-8 rounded-lg inline-flex items-center justify-center border border-line-subtle bg-elevated text-ink-secondary hover:text-ink-primary hover:bg-hoverwash transition-colors"
            >
              {theme === 'mineral' ? <Moon className="h-3.5 w-3.5" /> : <Sun className="h-3.5 w-3.5" />}
            </button>

            <button
              onClick={() => setCaptureOpen(true)}
              className="accent-button h-8 px-3.5 rounded-lg inline-flex items-center gap-1.5 text-xs transition-all"
            >
              <Plus className="h-3.5 w-3.5" strokeWidth={2.2} />
              <span className="hidden sm:inline">Capture</span>
            </button>

            <div ref={userRef} className="relative">
              <button
                onClick={() => setUserOpen((v) => !v)}
                aria-label="User menu"
                className="h-8 w-8 rounded-full text-[11px] font-semibold text-[#F7F4EE] flex items-center justify-center transition-opacity hover:opacity-90"
                style={{ backgroundColor: '#173B35' }}
              >
                {initials}
              </button>

              <AnimatePresence>
                {userOpen && (
                  <motion.div
                    initial={{ opacity: 0, y: 6, scale: 0.97 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: 4, scale: 0.97 }}
                    transition={{ duration: 0.14 }}
                    className="absolute right-0 top-[calc(100%+10px)] w-60 surface-card rounded-xl p-2 space-y-1 z-50"
                  >
                    <div className="px-2.5 py-2 border-b border-line-subtle">
                      <div className="text-xs font-semibold text-ink-primary truncate">{user?.full_name}</div>
                      <div className="text-[11px] font-mono text-ink-muted truncate">{user?.email}</div>
                    </div>
                    <div className="px-2.5 py-1.5 rounded-lg bg-signal-okTint text-signal-ok flex items-center gap-2 text-[11px] font-medium">
                      <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
                      Zero-AI · Rule-Based
                    </div>
                    <button
                      onClick={() => { setShortcutsOpen(true); setUserOpen(false); }}
                      className="w-full flex items-center gap-2 px-2.5 py-2 rounded-lg text-xs text-ink-secondary hover:text-ink-primary hover:bg-hoverwash"
                    >
                      <Keyboard className="h-3.5 w-3.5" /> Shortcuts
                    </button>
                    <button
                      onClick={() => { navigate('/app/admin'); setUserOpen(false); }}
                      className="w-full flex items-center gap-2 px-2.5 py-2 rounded-lg text-xs text-ink-secondary hover:text-ink-primary hover:bg-hoverwash"
                    >
                      <Settings className="h-3.5 w-3.5" /> Account &amp; Audit
                    </button>
                    <button
                      onClick={() => { logout(); navigate('/'); }}
                      className="w-full flex items-center gap-2 px-2.5 py-2 rounded-lg text-xs text-signal-err hover:bg-signal-errTint"
                    >
                      <LogOut className="h-3.5 w-3.5" /> Sign out
                    </button>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </div>
        </div>
      </header>

      {/* Main Content Stage with Smooth Directional Slide+Fade Transitions */}
      <main className="flex-1 min-w-0 pb-26 pt-2" style={{ paddingBottom: '6.5rem' }}>
        <AnimatedRouteView direction={direction} />
      </main>

      {/* Refined Platform Modules Sheet */}
      <AnimatePresence>
        {appsOpen && (
          <>
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="fixed inset-0 z-40 bg-black/25 backdrop-blur-[1px]"
              onClick={() => setAppsOpen(false)}
            />
            <motion.div
              initial={{ opacity: 0, y: 16, scale: 0.97 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 10, scale: 0.97 }}
              transition={{ duration: 0.18, ease: [0.25, 1, 0.5, 1] }}
              className="fixed bottom-22 left-1/2 -translate-x-1/2 z-50 w-[min(92vw,560px)] surface-card rounded-2xl p-4"
              style={{ bottom: '5.5rem' }}
            >
              <div className="flex items-center justify-between px-1 pb-3 mb-3 border-b border-line-subtle">
                <span className="text-[11px] font-mono uppercase tracking-[0.12em] text-ink-muted">
                  Platform &amp; Operations
                </span>
                <button
                  onClick={() => setAppsOpen(false)}
                  className="p-1 rounded-lg hover:bg-hoverwash text-ink-muted hover:text-ink-primary"
                  aria-label="Close app launcher"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                {PLATFORM_APPS.map((app) => {
                  const Icon = app.icon;
                  return (
                    <button
                      key={app.to}
                      onClick={() => navigate(app.to)}
                      className={`text-left p-3 rounded-xl border border-line-subtle hover:border-line-strong transition-all hover:-translate-y-0.5 ${app.swatch}`}
                    >
                      <span
                        className="h-8 w-8 rounded-lg flex items-center justify-center text-[#F7F4EE] mb-2.5"
                        style={{ backgroundColor: app.color }}
                      >
                        <Icon className="h-4 w-4" strokeWidth={1.85} />
                      </span>
                      <div className="text-xs font-semibold text-ink-primary">{app.label}</div>
                      <div className="text-[11px] text-ink-secondary mt-0.5 leading-snug">{app.desc}</div>
                    </button>
                  );
                })}
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>

      {/* Sleek Executive Deep-Pine Floating Bottom Dock */}
      <nav
        aria-label="Primary dock navigation"
        className="fixed bottom-4 left-1/2 -translate-x-1/2 z-40 max-w-[96vw]"
      >
        <div className="dock-glass rounded-2xl px-2 py-1.5 flex items-center gap-0.5 overflow-x-auto">
          {DOCK_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = item.end
              ? location.pathname === item.to
              : location.pathname.startsWith(item.to);

            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                className="relative flex flex-col items-center justify-center px-3 sm:px-3.5 py-1.5 rounded-xl focus:outline-none shrink-0"
              >
                {isActive && (
                  <motion.span
                    layoutId="dock-active-tab"
                    transition={{ type: 'spring', stiffness: 420, damping: 34 }}
                    className="absolute inset-0 rounded-xl"
                    style={{ backgroundColor: item.color }}
                  />
                )}
                <span
                  className="relative z-10 flex items-center justify-center h-5 w-5 transition-colors"
                  style={{ color: isActive ? '#FCF9F3' : 'rgba(242, 238, 230, 0.72)' }}
                >
                  <Icon className="h-[17px] w-[17px]" strokeWidth={isActive ? 2.1 : 1.7} />
                </span>
                <span
                  className="relative z-10 text-[10px] mt-0.5 font-medium tracking-wide transition-colors"
                  style={{ color: isActive ? '#FCF9F3' : 'rgba(242, 238, 230, 0.68)' }}
                >
                  {item.label}
                </span>
              </NavLink>
            );
          })}

          <span className="h-7 w-px bg-white/15 mx-1.5 shrink-0" />

          <button
            onClick={() => setAppsOpen((v) => !v)}
            className="relative flex flex-col items-center justify-center px-3 py-1.5 rounded-xl shrink-0"
            aria-label="More platform apps"
          >
            {(appsOpen || isPlatformRoute) && (
              <motion.span
                layoutId="dock-active-tab"
                transition={{ type: 'spring', stiffness: 420, damping: 34 }}
                className="absolute inset-0 rounded-xl"
                style={{ backgroundColor: '#B84A27' }}
              />
            )}
            <span
              className="relative z-10 flex items-center justify-center h-5 w-5"
              style={{ color: appsOpen || isPlatformRoute ? '#FCF9F3' : 'rgba(242, 238, 230, 0.72)' }}
            >
              <Grid className="h-[17px] w-[17px]" strokeWidth={1.8} />
            </span>
            <span
              className="relative z-10 text-[10px] mt-0.5 font-medium tracking-wide"
              style={{ color: appsOpen || isPlatformRoute ? '#FCF9F3' : 'rgba(242, 238, 230, 0.68)' }}
            >
              More
            </span>
          </button>
        </div>
      </nav>

      <CommandPalette open={paletteOpen} onClose={() => setPaletteOpen(false)} onQuickCapture={() => setCaptureOpen(true)} />
      <QuickCaptureModal open={captureOpen} onClose={() => setCaptureOpen(false)} onSaved={() => window.dispatchEvent(new CustomEvent('tzx:refresh'))} />

      <Dialog open={shortcutsOpen} onClose={() => setShortcutsOpen(false)} title="Keyboard Shortcuts" width="max-w-md">
        <div className="space-y-1.5 text-xs">
          {[
            ['Ctrl / Cmd + K', 'Command Palette'],
            ['C', 'Quick Capture URL'],
            ['G then W', 'Desk'],
            ['G then B', 'Browser Core'],
            ['G then S', 'Sessions'],
            ['G then R', 'Research'],
            ['G then V', 'Knowledge Vault'],
            ['G then C', 'Collections'],
            ['G then D', 'Reading Studio'],
            ['G then T', 'Team Hub'],
          ].map(([k, desc]) => (
            <div key={k} className="flex items-center justify-between py-2 border-b border-line-subtle last:border-0">
              <span className="text-ink-secondary">{desc}</span>
              <Kbd>{k}</Kbd>
            </div>
          ))}
        </div>
      </Dialog>
    </div>
  );
}
