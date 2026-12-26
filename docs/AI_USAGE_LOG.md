# AI Usage Log — Cravely AI · Twiggy Genie

This project was designed, architected, and owned by the developer. Lightweight AI coding assistance was used selectively for boilerplate scaffolding, refactoring suggestions, and test review; all architecture decisions, security guardrails, debugging verification, and deployment configuration were reviewed and approved by the developer.

| Area | How AI Assistance Was Used | Developer Review & Changes |
| --- | --- | --- |
| **Backend & MCP Server** | Boilerplate scaffolding for FastAPI routes, Pydantic schemas, and MCP tool wrappers | Verified exact tool names (`search_restaurants` → `cancel_order`), fixed `/mcp` mount path and remote `421` DNS-rebinding lock, and audited auth/isolation |
| **Guardrails & Concurrency** | Suggestions for diet/allergen alias checks and atomic SQL CAS updates | Verified against hidden trap tests (`15/15`), enforced missing-allergen blocking, and validated simulator `CANCELLED` race protection |
| **Genie Agent & Evals** | Prompt tightening, SSE streaming refactor, and retry/failover test cases | Added Guards `0a`–`0c`/`1` after observing live confirmation-doubling bugs and checked all `31/31` pytest cases |
| **Frontend Modularization** | Component/hook extraction suggestions (`useAuth`, `useCart`, `useOrders`, `useChat`, `useVoice`, `useWeather`) | Tested responsive layouts, fixed `activeOrder` cache isolation and `null → userId` race, and verified builds & Playwright E2E |
| **Documentation & CI** | Drafting doc structure and GitHub Actions YAML | Audited all claims against executed tests, removed stale metrics, and verified public repo & secret scans |
