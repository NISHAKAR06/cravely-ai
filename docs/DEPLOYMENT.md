# DEPLOYMENT.md — Production Deployment Guide

## Recommended Free Architecture
- **Database:** Neon PostgreSQL (`sslmode=require` normalized automatically to `ssl=require` for `asyncpg`)
- **Backend + `/mcp`:** Oracle Cloud Always Free VM (`docker-compose.prod.yml` + `deploy/Caddyfile` with auto-HTTPS & unbuffered SSE) — **or** Render Docker Blueprint (`render.yaml`)
- **Frontend:** Vercel (`frontend/vercel.json` SPA rewrites + security headers)

## 1. Backend — Option A: Oracle Cloud Always Free VM (Recommended)
1. Provision an Ubuntu VM and open TCP ports `80` and `443` in both the VCN Security List and VM firewall.
2. Install Docker + Compose plugin, clone this repository, and create `.env` from `.env.example`.
3. Set `API_DOMAIN=<VM_PUBLIC_IP>.sslip.io` (or your custom domain), `ENVIRONMENT=production`, `DATABASE_URL=<Neon URL>`, `SECRET_KEY=<64-char hex>`, `CORS_ORIGINS=https://<your-vercel-app>.vercel.app`, `SIMULATOR_API_KEY=<secret>`, and at least one LLM key (`GEMINI_API_KEY`, `GROQ_API_KEY`, or `OPENROUTER_API_KEY`).
4. Launch:
   ```bash
   docker compose -f docker-compose.prod.yml up -d --build
   ```
   Caddy automatically provisions Let's Encrypt HTTPS, compresses responses with `gzip`, and sets `flush_interval -1` for unbuffered SSE streaming.

## 2. Backend — Option B: Render Blueprint (`render.yaml`)
- Connect the GitHub repository → **Blueprint** (`render.yaml`).
- Provide the same production environment variables (`DATABASE_URL`, `CORS_ORIGINS`, LLM keys).
- Startup runs:
  ```bash
  alembic upgrade head && python -m app.db.seed && uvicorn app.main:app --host 0.0.0.0 --port ${PORT:-8000}
  ```
- Health check path: `/health`
- MCP endpoint: `https://<your-backend-domain>/mcp`

## 3. Frontend (Vercel)
- Root directory: `frontend`
- Build command: `npm run build`
- Output directory: `dist`
- Required environment variable:
  - `VITE_API_BASE_URL=https://<your-backend-domain>`
- `getMcpEndpointUrl()` derives `https://<your-backend-domain>/mcp` dynamically — zero hardcoded `localhost` references.
- `frontend/vercel.json` rewrites all routes (`/`, `/login`, `/signup`, `/sandbox`, `/app/*`) to `/index.html`.
