# TABZERO X — Product Design, Information Architecture & Design System

**Tagline:** *Take Control of Your Digital Workspace.*  
**Category:** Enterprise Browser Intelligence, Digital Workspace Organization & Knowledge Management Platform  
**Engineering Principle:** 100% deterministic, rule-based software engineering. Zero AI, zero ML, zero LLM APIs, zero embeddings.

---

## 1. User Personas

| Persona | Primary Pain Point | Core TABZERO X Workflow |
| --- | --- | --- |
| **Priya — Staff Backend Engineer** | 80+ tabs across 4 Chrome windows spanning React, FastAPI, PostgreSQL docs, GitHub PRs, and RFCs; loses context after restarts or meetings. | Browser Intelligence auto-groups by domain rule, normalizes URLs, deduplicates; saves a named session before standups; restores cleanly later. |
| **Dr. Marcus — Principal Researcher** | Scattered academic PDFs, citations, and blog notes across bookmarks with no structured reading state or annotation trail. | Research Workspace projects hold source folders, tags, verbatim passage excerpts, annotations, and link directly into Reading Studio. |
| **Elena — Management Consultant** | Switches between 3 client engagements weekly; needs strict tenant isolation and exportable briefing packets. | Separate Personal & Organization workspaces, strict RBAC, deterministic capture rules per client domain, shareable collections & Markdown exports. |
| **David — Engineering Manager / Admin** | Needs team onboarding kits, shared runbooks, visibility into retention policies, and auditable access without invasive employee tracking. | Team Workspaces with role-based permissions, Integrations Center (honest credential state), Audit Events, and transparent aggregate analytics. |

---

## 2. Core User Journeys

1. **Tab Chaos → Structured Workspace**  
   Open Chrome Extension → Inspect current window tabs → Detect exact & tracking-stripped duplicates → Apply deterministic grouping rules → Save snapshot or sync to Browser Intelligence workbench → Bulk-save to Collection or safely close duplicates with confirmation.
2. **Research Project Lifecycle**  
   Create Research Project → Add sources via quick capture, manual URL, or browser sync → Organize into folders & tags → Highlight passages & record notes → Mark reading status (`unread` → `in_progress` → `completed`) in Reading Studio → Export project dossier as Markdown/JSON.
3. **Deterministic Automation Loop**  
   Create `WHEN resource saved` rule → Configure `IF domain equals github.com AND path contains /docs` → `THEN assign to collection "Engineering Docs" + add tag "reference"` → Run Dry-Run tester with sample URL to inspect rule trace → Activate rule → Audit every execution in History log (loop guard blocks re-triggering on rule-mutated events).
4. **Team Collaboration with Isolation**  
   Create Organization → Invite member with role (`viewer` / `member` / `admin`) → Share a Collection or Research Project → Collaborators comment and append notes → Backend enforces org boundary (`organization_id`) on every query; personal resources remain strictly private.

---

## 3. Original Design System — *Architectural Paper & Technical Ink*

TABZERO X avoids generic dark-purple AI aesthetics and repeated card grids. Its visual grammar draws from **Swiss archival catalogs, engineering blueprints, and precision desktop instruments**.

### Color Tokens
- **Canvas (`--bg-canvas`)**: `#FAF9F6` (Warm archival paper)
- **Elevated Surface (`--bg-surface`)**: `#FFFFFF`
- **Recessed Pane (`--bg-recessed`)**: `#F2F0EB`
- **Hover Wash (`--bg-hover`)**: `#ECE9E2`
- **Hairline Border (`--border-subtle`)**: `#E4E0D8`
- **Strong Border (`--border-strong`)**: `#CBC5B8`
- **Primary Ink (`--ink-primary`)**: `#161614`
- **Secondary Ink (`--ink-secondary`)**: `#52504A`
- **Muted Ink (`--ink-muted`)**: `#757168` (WCAG AA compliant contrast on `#FAF9F6`)
- **Primary Accent — Signal Cobalt (`--accent`)**: `#1D42D8` (hover `#1633AD`, tint `#EEF2FF`)
- **Semantic Forest (`--status-ok`)**: `#18794E` (tint `#ECFDF3`)
- **Semantic Amber (`--status-warn`)**: `#B45309` (tint `#FEF3C7`)
- **Semantic Vermilion (`--status-err`)**: `#C23228` (tint `#FEE2E2`)
- **Semantic Slate (`--status-muted`)**: `#475569` (tint `#F1F5F9`)

### Reading Studio Themes
- **Paper**: `#FAF9F6` bg / `#1B1B18` ink
- **Sepia**: `#F4EFE2` bg / `#2B251B` ink
- **Night**: `#141413` bg / `#E6E3DC` ink

### Typography System
- **Editorial Display (`--font-serif`)**: `Newsreader`, `Georgia`, serif (Landing hero, Reading Studio body, section pullouts)
- **UI Interface (`--font-sans`)**: `IBM Plex Sans`, `Inter`, system-ui, sans-serif (App navigation, forms, dense controls, tables)
- **Technical Mono (`--font-mono`)**: `IBM Plex Mono`, `JetBrains Mono`, ui-monospace, monospace (URLs, normalized diffs, rule clauses, API keys, counts, keyboard shortcuts)
- `font-variant-numeric: tabular-nums` enforced on counts, analytics, timers, and timestamps.

### Spacing, Radius & Motion Rules
- **Base grid**: `4px` (`--space-1` to `--space-16`).
- **Radius**: Crisp, restrained geometry — `4px` for inputs/badges/rows, `6px` for buttons/controls, `8px` for panels/dialogs, `0px` for full-bleed split panes & hairline ledgers. No puffy rounded-2xl pill soup.
- **Borders over shadows**: Elevation relies on `1px solid` hairlines and subtle tonal shifts; shadows reserved exclusively for floating menus, popovers, dialogs, and the Command Palette.
- **Motion**: Purposeful, fast (`120ms–200ms`, ease-out) state transitions only — panel slides, dialog fade-scale, toast entry, reading progress. Honors `prefers-reduced-motion`.

---

## 4. Distinct Page Compositions

| Route | Composition Pattern | Why It Fits the Task |
| --- | --- | --- |
| `/` (Public Website) | Editorial scroll storytelling + live interactive Browser-to-Workspace demo | Communicates commercial value and deterministic philosophy without dashboard chrome. |
| `/login`, `/register` | Split architectural blueprint & auth form | Grounded onboarding with clear zero-AI privacy commitment. |
| `/app` (Personal Workspace) | Asymmetric 65/35 Morning Desk | Prioritizes active projects, recent captures, and quick session restore over decorative KPI cards. |
| `/app/browser` | Dense 3-pane IDE Workbench (Groups / Tab Ledger / Normalization Inspector) | High-density tab triage, multi-selection, duplicate comparison, and bulk operations. |
| `/app/research` | Resizable Studio Canvas (Folder rail / Sources & Passage Notes) | Keeps sources, context notes, and annotations visible simultaneously. |
| `/app/vault` | Library Catalog with prominent Command Search + Facet Bar + Slide-over Detail | Optimized for fast deterministic retrieval and transparent match-reason inspection. |
| `/app/sessions` | Chronological Snapshot Timeline + Side-by-Side Diff View | Visualizes saved browser states and prevents accidental duplicate restores. |
| `/app/reading` | Distraction-free 68ch Serif Reading Desk with margin notes & manual timer | Eliminates visual clutter for sustained technical or academic reading. |
| `/app/collections` | Nested Hierarchy Tree + Drag-and-Drop Organizer | Tactile curation, reordering, merging, and sharing with keyboard fallbacks. |
| `/app/team` | Shared Organization Hub with clear scope banner & tabbed workflows | Visually prevents confusion between private personal items and shared org assets. |
| `/app/analytics` | Clean Hairline Analytical Report | Presents real event-derived metrics and explicit privacy/no-surveillance guarantees. |
| `/app/integrations` | Independent Connector Registry with live state pills | Honest connection lifecycle (`Not Configured` vs `Connected` vs `Error`). |
| `/app/automations` | Visual `WHEN → IF → THEN` Deterministic Pipeline + Dry-Run Trace | Makes every automated rule explainable and testable before activation. |
| `/app/developer` | Two-column Technical Documentation + Live API Request Console | Familiar reference ergonomics for engineers integrating via REST/webhooks. |
| `/app/admin` | Structured Tabbed Enterprise Administration | Clear RBAC, retention policies, audit logs, and full data export/deletion. |

---

## 5. Accessibility & Interaction Standards
- Full keyboard navigation: `Ctrl+K` / `Cmd+K` Command Palette, `g <key>` navigation chords, `/` search focus, `?` shortcut modal, `Escape` closes overlays.
- Visible `:focus-visible` cobalt rings (`2px solid #1D42D8`, offset `2px`).
- ARIA landmarks, dialog focus trapping/labels, `aria-live` status toasts, semantic tables & buttons.
- Destructive actions always require explicit confirmation dialogs (and Offer Undo where reversible).
- Keyboard-accessible "Move to collection" alternative alongside drag-and-drop.
