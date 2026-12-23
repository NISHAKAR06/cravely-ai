---
noteId: "a3df7000fed311f1a715c3d43e2daea2"
tags: []

---

# DEPLOYMENT.md — Production Deployment Guide

## Target Stack
- **Database:** Neon PostgreSQL (`sslmode=require` normalized automatically to `ssl=require` for `asyncpg`)
- **Backend:** Render (Docker / Python 3.12 + `uv`)
- **Frontend:** Vercel (Vite static build)

## 1. Backend (Render)
- Root directory: repo root (Dockerfile at `backend/Dockerfile`) OR service directory `backend/`.
- Required environment variables:
  - `ENVIRONMENT=production`
  - `DATABASE_URL=<Neon connection string>`
  - `SECRET_KEY=<random 64-char hex string>`
  - `CORS_ORIGINS=https://<your-vercel-app>.vercel.app`
  - `SIMULATOR_API_KEY=<random secret for admin ticks>`
  - `GEMINI_API_KEY`, `GROQ_API_KEY`, `OPENROUTER_API_KEY` (at least one)
  - `LLM_PROVIDER_ORDER=gemini,groq,openrouter`
- Pre-deploy / startup migration command:
  ```bash
  cd backend
  uv run alembic upgrade head
  uv run python -m app.db.seed
  uvicorn app.main:app --host 0.0.0.0 --port $PORT
  ```
- Health check path: `/health`
- MCP endpoint: `https://<your-render-app>.onrender.com/mcp`

## 2. Frontend (Vercel)
- Root directory: `frontend`
- Build command: `npm run build`
- Output directory: `dist`
- Required environment variable:
  - `VITE_API_BASE_URL=https://<your-render-app>.onrender.com`
- `getMcpEndpointUrl()` automatically derives `https://<your-render-app>.onrender.com/mcp` — zero hardcoded `localhost` references.
