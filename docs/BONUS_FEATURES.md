---
noteId: "cf3fd14000ea11f29f4ee969b83df1a2"
tags: []

---

# Bonus & Good-to-Have Features — Cravely AI · Twiggy Genie

Overview of the **Good-to-Have (G1–G3)** and **Bonus** capabilities implemented alongside the mandatory requirements. Every feature shares the same backend guardrails, PostgreSQL database, and authentication model.

---

## Good-to-Have Features

| ID | Feature | Implementation | Status |
| --- | --- | --- | --- |
| **G1** | **Streaming Replies & Readable Tool-Call Trace** | Word-boundary SSE chunking (`3` words/`4ms`) in `backend/app/agent/genie.py` with collapsible `Worked for Xs` accordions showing exact arguments, responses, latencies, and guardrail blocks. | Implemented |
| **G2** | **Preference Memory from Past Orders** | `commerce.get_user_preferences()` summarizes past orders, top restaurants, and favorite dishes into Genie's system prompt on every turn. | Implemented |
| **G3** | **Live Order Tracking in Chat (SSE)** | Authenticated `fetch()` SSE stream pushes status updates (`PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED`) into a single in-place order card inside Genie Chat and the Live Order panel. | Implemented |

---

## Bonus Features

| Feature | How It Works | Where to Find It | Status |
| --- | --- | --- | --- |
| **Voice Ordering (Speech In & Out)** | Browser-native Web Speech API (`SpeechRecognition` / `webkitSpeechRecognition` with `lang: 'en-IN'` for English & Hinglish) streams speech into the chat input; `speechSynthesis` powers an auto-speak toggle and per-message **Listen / Stop** buttons with markdown stripping. Zero new API keys, zero backend changes. | `frontend/src/hooks/useVoice.ts`, Genie Chat composer (`App.tsx`) | Implemented |
| **Hinglish Comprehension** | System prompt and confirmation regexes (`haan`, `han`, `ha`, `kar do`, `kardo`) understand natural Hinglish food requests, budget filters, allergen exclusions, and confirmations. | `backend/app/agent/genie.py` | Implemented |
| **Time-of-Day Suggestions** | `_time_of_day_hint()` injects meal context (`morning/breakfast`, `lunch`, `evening snacks/chai`, `dinner`, `late night`) into every Genie turn. | `backend/app/agent/genie.py` | Implemented |
| **Weather-Based Suggestions** | Optional client-side call to the free, no-key **Open-Meteo API** (`api.open-meteo.com`) using the user's `profile.lat` / `profile.lng` (15-min in-memory cache). Shows a one-click diet/budget-aware suggestion chip; fails silently if offline or blocked. | `frontend/src/hooks/useWeather.ts`, Genie Chat (`App.tsx`) | Implemented |
| **Group Orders via Shared Link** | Hosts click **Share as Group Order** in the Live Cart to create a time-limited `/group/:code` link (`4h` TTL). Friends open it in any browser (no login required), enter their name, and add/remove dishes from that restaurant with live participant totals. Public views expose zero host PII. When the host clicks **Import to My Cart & Checkout**, items aggregate and pass through `commerce.add_to_cart()` guardrails (diet, allergens, closed restaurant, `> ₹2,000` check). | `backend/app/services/group_orders.py`, `backend/alembic/versions/0002_group_orders.py`, `frontend/src/components/group/GroupOrderPage.tsx`, `/group/:code` | Implemented |

---

## Extra Quality-of-Life Additions
- **Multi-LLM Fallback + BYOK Keys:** Automatic failover (`Gemini → Groq → OpenRouter`) with transient retry/backoff and optional browser-only `localStorage` API keys.
- **Deterministic Read-Only Fast-Paths:** Unambiguous `"view cart"` and `"track my order"` messages hit PostgreSQL directly with full SSE tool traces.
- **Chat History Management:** Search, reopen, and delete saved Genie conversations (`/app/history`).
- **Favourites & Rich Catalog Filters:** Multi-cuisine, dietary, rating, price, ETA sorting, distinct allergen chips (`Peanut` vs `Tree Nut`), and inline menu quantity controls.
- **No Extra Env Vars Required:** Voice ordering and weather suggestions work out of the box on Vercel without additional secrets.
