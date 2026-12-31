# TABZERO X

**Take Control of Your Digital Workspace.**

TABZERO X is an enterprise browser intelligence, digital workspace organization, and knowledge management platform engineered entirely with **conventional, deterministic software engineering** — zero AI, zero ML, zero LLM APIs, and zero embeddings.

---

## Key Capabilities

- **Browser Core (`Browser Intelligence`)**: URL normalization (tracking parameter stripping & anchor cleanup), SHA-256 duplicate detection, domain-rule tab grouping, bulk selection/triage with confirmation dialogs, URL batch import, and Chrome MV3 sync.
- **Session Restoration**: Save multi-window browser snapshots, review URLs before restoring, prevent duplicate restoration, inspect restoration history, and compare two sessions side-by-side.
- **Research Workspace**: Research projects with objectives, folders, attached sources (primary/reference/evidence/citation), passage excerpts, structured notes, and Markdown dossier exports.
- **Knowledge Vault**: Deterministic full-text search across titles, URLs, tags, notes, and passages with **explicit `match_reasons` explanations**, bounded Levenshtein typo fallback, faceted filtering, version history, archive/restore, and JSON/CSV/Markdown exports.
- **Reading Studio**: Distraction-free 68ch serif reading canvas with Paper/Sepia/Night themes, font scaling, manual reading timer, progress tracking, and session notes.
- **Collections**: Nested collection tree with real HTML5 drag-and-drop, keyboard-accessible Move controls, collection merging, sharing toggles, and HTML Bookmark / JSON exports.
- **Team Knowledge Workspace**: Multi-tenant organizations, sub-teams, hashed invitation tokens, backend-enforced 4-tier RBAC (`owner`, `admin`, `member`, `viewer`), shared collections/projects, and comments.
- **Deterministic Automation Studio**: Transparent `WHEN → IF → THEN` rule engine with dry-run trace testing, loop prevention (`max_depth = 1`), manual runs, and immutable execution logs.
- **Integration Center**: Independent adapters with Fernet-encrypted credentials and **honest connection status** (live verification for GitHub, Slack, and Notion; never fakes connected states).
- **Productivity Analytics**: Real database/event-derived metrics with zero employee surveillance.
- **Developer API Portal & Admin**: SHA-256 hashed API keys (`X-API-Key: tzx_live_...`), outbound webhook registry, live API tester, audit event logs, and full workspace JSON export.
- **Chrome Extension (Manifest V3)**: Popup capture, active tab/window sync, native domain tab grouping, duplicate tab cleanup, context menus, and options page with minimum permissions rationale.

---

## Architecture

| Layer | Technology |
| --- | --- |
| Web Frontend | React 18, TypeScript, Vite, Tailwind CSS, Recharts, Lucide |
| Browser Extension | Chrome Manifest V3, TypeScript, esbuild |
| Backend API | Python 3.12, FastAPI, Pydantic v2, SQLAlchemy 2.0, Alembic |
| Primary Database | PostgreSQL 16 (SQLite supported for local quickstart & pytest) |
| Cache / Infra | Redis 7, Docker, Docker Compose, Nginx |
| Testing | Pytest, Vitest, React Testing Library |

See [docs/](docs/) for detailed architecture, database ER schema, security model, extension setup, API reference, and known limitations.

---

## Quick Start (Local Development)

### 1. Backend
```bash
cd backend
python -m venv .venv
# Windows: .venv\Scripts\activate  |  macOS/Linux: source .venv/bin/activate
pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000
```
API docs are available at `http://localhost:8000/docs`. Health check: `http://localhost:8000/health`.

### 2. Frontend
```bash
cd frontend
npm install
npm run dev
```
Open `http://localhost:5173`. Register a new account to initialize your clean personal workspace (an optional explicit **Load Sample Dataset** button is shown inside empty workspaces).

### 3. Chrome Extension (Manifest V3)
```bash
cd extension
npm install
npm run build
```
1. Open `chrome://extensions` in Chrome.
2. Enable **Developer mode**.
3. Click **Load unpacked** and select `extension/dist`.
4. Open the extension **Options**, set your API URL (`http://localhost:8000/api/v1`), and paste an API key generated in **Developer API Portal**.

### 4. Docker Compose (PostgreSQL 16 + Redis 7 + Backend + Frontend)
```bash
cp .env.example .env
# Edit .env and set a strong SECRET_KEY
docker compose up --build
```
Open `http://localhost:8080`.

---

## Running Tests
```bash
# Backend unit & integration tests (isolated temp SQLite DB)
cd backend && pytest -v

# Frontend unit & component tests
cd frontend && npm test

# Type check & production builds
cd frontend && npm run build
cd extension && npm run build
```

---

## Security & No-AI Statement
- **No AI/ML**: Zero generative AI, LLM APIs, embeddings, or autonomous agents exist anywhere in this codebase.
- **No Hardcoded Secrets**: All production keys are supplied via environment variables (see `.env.example`).
- **Tenant Isolation**: Every workspace query scopes strictly by verified membership in the backend.
- **No Surveillance**: Analytics reflect only the user's own workspace records.

## Known Limitations
See [docs/KNOWN_LIMITATIONS.md](docs/KNOWN_LIMITATIONS.md) for an honest breakdown of Release 1.0 boundaries.
