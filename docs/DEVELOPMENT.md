# TABZERO X — Development & Testing Guide

## Environment Setup
- **Python:** 3.12+
- **Node.js:** 20+ (tested on v24.12.0)
- **Docker / Compose:** Optional for full PostgreSQL 16 + Redis 7 stack

## Windows PowerShell Note
If `npm.ps1` is blocked by execution policy, invoke `npm.cmd` directly (e.g., `npm.cmd install`, `npm.cmd run dev`, `npm.cmd test`).

## Backend Development
```bash
cd backend
python -m venv .venv
.venv\Scripts\python.exe -m pip install -r requirements.txt
.venv\Scripts\python.exe -m uvicorn app.main:app --reload --port 8000
```

## Frontend Development
```bash
cd frontend
npm.cmd install
npm.cmd run dev
```

## Running Automated Verification
```bash
# Backend pytest suite (uses isolated temp SQLite database)
cd backend
.venv\Scripts\python.exe -m pytest -v

# Frontend Vitest + React Testing Library
cd frontend
npm.cmd test

# Production TypeScript & Vite build
cd frontend
npm.cmd run build

# Chrome Extension MV3 build
cd extension
npm.cmd run build
```

## Alembic Migrations (PostgreSQL)
```bash
cd backend
set DATABASE_URL=postgresql+psycopg2://tabzero:password@localhost:5432/tabzero_x
alembic revision --autogenerate -m "initial schema"
alembic upgrade head
```
