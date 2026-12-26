# DEPLOYMENT.md — Production Deployment Guide

## Live Production Endpoints
- **Frontend (Vercel):** `https://cravely-aifrontend.vercel.app/` (SPA rewrite verified `200 OK`)
- **Backend Health (Render):** `https://cravely-ai-backend.onrender.com/health` (`200 OK`)
- **MCP Endpoint (Streamable HTTP):** `https://cravely-ai-backend.onrender.com/mcp` (`15/15` hidden MCP traps passed)
- **CORS:** Verified `Access-Control-Allow-Origin: https://cravely-aifrontend.vercel.app`

## Recommended Free Architecture (No Credit Card Required)
- **Database:** Neon PostgreSQL (`sslmode=require` normalized automatically to `ssl=require` for `asyncpg`)
- **Backend + `/mcp`:** Render Free Docker Web Service (`render.yaml` Blueprint)
- **Frontend:** Vercel (`frontend/vercel.json` SPA rewrites + security headers)

## 1. Backend — Render (Primary, No Credit Card)
1. Sign in to [dashboard.render.com](https://dashboard.render.com) with GitHub.
2. Click **New + → Blueprint** and select `NISHAKAR06/cravely-ai` (`main` branch).
   - `render.yaml` configures `runtime: docker`, `dockerfilePath: ./backend/Dockerfile`, `dockerContext: .`, `healthCheckPath: /health`, and auto-generates `SECRET_KEY` and `SIMULATOR_API_KEY`.
3. Provide the remaining environment variables in Render:
   - `DATABASE_URL` = your Neon PostgreSQL connection string
   - `CORS_ORIGINS` = `https://<your-vercel-app>.vercel.app` (exact origin, no trailing slash)
   - `GEMINI_API_KEY` (and optional `GROQ_API_KEY`, `OPENROUTER_API_KEY`)
4. Startup command (in `backend/Dockerfile`):
   ```bash
   alembic upgrade head && python -m app.db.seed && uvicorn app.main:app --host 0.0.0.0 --port ${PORT:-8000}
   ```
   - **Existing pre-Alembic database note:** Run `uv run alembic stamp head` once locally against `DATABASE_URL` before the first Render deploy if tables already exist.
5. Verify:
   - Health check: `https://<your-render-app>.onrender.com/health` → `{"status":"ok","mcp_endpoint":"/mcp"}`
   - MCP endpoint: `https://<your-render-app>.onrender.com/mcp`
6. *(Optional)* Add a free ping monitor (e.g. UptimeRobot / cron-job.org) hitting `/health` every 10 minutes to prevent free-tier cold starts.

## 2. Frontend — Vercel (No Credit Card)
- Root directory: `frontend`
- Build command: `npm run build`
- Output directory: `dist`
- Required environment variable:
  - `VITE_API_BASE_URL=https://<your-render-app>.onrender.com` (no trailing slash)
- `getMcpEndpointUrl()` derives `https://<your-render-app>.onrender.com/mcp` dynamically — zero hardcoded `localhost` references.
- **No extra env vars needed** for Voice Ordering (browser Web Speech API) or Weather-Based Suggestions (no-key Open-Meteo API).
- `frontend/vercel.json` rewrites all routes (`/`, `/login`, `/signup`, `/sandbox`, `/app/*`) to `/index.html` and sets security headers.

## 3. Alternative — Self-Hosted VM (`docker-compose.prod.yml`)
For teams/environments with a VPS (e.g. Oracle Cloud Always Free VM, AWS, or DigitalOcean):
1. Open TCP ports `80` and `443` (and UDP `443`).
2. Set `API_DOMAIN=<your-domain>` (or `<VM_PUBLIC_IP>.sslip.io`) plus all production variables in `.env`.
3. Run:
   ```bash
   docker compose -f docker-compose.prod.yml up -d --build
   ```
   `deploy/Caddyfile` handles automatic Let's Encrypt HTTPS, `gzip`, and `flush_interval -1` for unbuffered SSE streaming.

## 4. Post-Deploy Verification
```powershell
curl https://<your-render-app>.onrender.com/health
cd backend
uv run python -m evals.test_hidden_mcp --base-url https://<your-render-app>.onrender.com
```
