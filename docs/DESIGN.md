# Cravely AI · Twiggy Genie Design System

Clean, calm light-mode food-commerce and conversational ordering studio with restrained blue accents, generous whitespace, and zero visual clutter.

## Color Tokens
| Token | Hex | Role |
|---|---|---|
| `--surface-canvas` | `#ffffff` | Primary background canvas |
| `--surface-panel` | `#f8fafd` | Sidebar, cards, and prompt composer |
| `--surface-subtle` | `#f0f4f9` | Chips, pills, and user message bubbles |
| `--surface-hover` | `#e8eef7` | Interactive hover surface |
| `--border-hairline` | `#e0e3e7` | Crisp subtle borders |
| `--accent-primary` | `#0d55d4` | Primary action, active states, focus ring |
| `--accent-ink` | `#07327c` | High-contrast accent text & headings |
| `--accent-soft` | `#74a4e4` | Soft gradient/highlight accent |
| `--text-primary` | `#1f1f1f` | Main readable body ink |
| `--text-muted` | `#5f6368` | Secondary labels & metadata |
| `--text-subtle` | `#828485` | Hints & placeholders |
| `--border-muted` | `#b7b9bc` | Disabled/secondary outlines |
| `--status-success` | `emerald-600/700` | Verified preview, delivered order, saved feedback |
| `--status-danger` | `#b3261e` | Guardrail blocks, validation errors, destructive actions |
| `--status-warning` | `amber-600` | Budget warnings, > ₹2,000 confirmation notice |

## Typography
- **Display / Headings:** `Google Sans`, `Inter`, `system-ui`, `Arial`, sans-serif (weights `500–700`, tight tracking)
- **Body:** `Inter`, `system-ui`, `Arial`, sans-serif (`14–16px`, line-height `1.5`)
- **Mono (Tool traces / MCP JSON / compact IDs):** `ui-monospace`, `SFMono-Regular`, `Menlo`, monospace

## Spacing & Radii
- **Base step:** `4px` (`8px` · `16px` · `24px` · `32px` · `40px` · `60px`)
- **Radii:** Pill (`50px` / `9999px`) for prompt bar, CTAs, nav items, and status chips; `24px` (`rounded-3xl`) for primary cards & modals; `16px` (`rounded-2xl`) for inline status/error notices
- **Max content width:** `1280px` (Landing Page), `1440px` (Studio shell)

## Route & Page Architecture
| Route | Surface | Key UI Elements |
|---|---|---|
| `/` | **Landing Page** (`LandingPage.tsx`) | Sticky light navbar (`Features`, `How it works`, `Cities & MCP`, `Sign In`, `Get Started`), hero with primary CTAs, interactive sample prompt preview card, 6-card features grid, 3-step overview, 6-city banner, subtle demo-environment footer disclaimer |
| `/group/:code` | **Group Order** (`GroupOrderPage.tsx`) | Public shareable page (no login required for friends) with copy-link header, participant name input, menu search/add/remove, live group bag totals, and host-only **Import to My Cart & Checkout** / **Cancel** actions |
| `/login` · `/signup` · `/sandbox` | **Auth Screens** (`App.tsx`) | Centered `460px` card with 3-tab pill switcher (`Instant Profile`, `Sign In`, `Create Account`), clickable brand mark & `Back to Home` button, diet/allergen/budget controls for instant profiles |
| `/app/home` | **Home** (`RestaurantsView.tsx`) | Personalized city header (honest budget copy matched against real dish prices), search/sort/multi-cuisine filters with active count & reset, visual restaurant cards, direct entry to Genie Chat |
| `/app/chat` | **Genie Chat** (`App.tsx`) | Welcome hero with suggestion pills & live **Open-Meteo weather chip**, user pill bubbles, assistant markdown prose with per-message **Listen/Stop** TTS toggle, collapsed `Worked for Xs` tool-call trace accordions, inline vector order-status cards with 5-step progress bar, inline retry notice cards, elevated pill prompt composer with **Web Speech mic** & **auto-speak** toggle |
| `/app/history` | **Chat History** (`ChatHistoryView.tsx`) | Search bar with `Clear`, `Refresh` & `New Chat` pills, conversation cards (title, relative timestamp, message count, `Active` badge, click to reopen, per-row trash delete with spinner), empty & error/retry states |
| `/app/restaurants` | **Restaurants** (`RestaurantsView.tsx`) | Filterable catalog (search, multi-select cuisines, rating, price, ETA, sort by rating/ETA/price, clear-all + count), cuisine-keyed thumbnail cards with ETA range, safe-dish badge, closed state & favourites toggle, slide-in menu view with per-dish safety badges |
| `/app/orders` | **My Orders** (`OrdersView.tsx`) | Order cards with compact `#XXXXXX` ID badge, item summary, total, ETA, 3-state progress bar (green completed, blue current, grey upcoming), actual last-updated time, and `Cancel Order` action (no customer-facing simulator controls) |
| `/app/favourites` | **Favourites** (`RestaurantsView.tsx`) | Saved restaurants for fast reordering and menu browsing |
| `/app/profile` | **My Profile** (`ProfileView.tsx`) | Account summary header (avatar initials, full name, email, diet/city pills), **Personal Details & Preferences** form (editable full name, read-only email, city, diet, delivery address, allergen shield chips, default budget), and **Change Password** form (show/hide toggle, match/length checks, sandbox notice) |

## Shared Shell & Modals
- **Left Navigation Sidebar (`Sidebar.tsx`):** `Cravely` brand mark, primary `New Chat` pill button, navigation links (`Home`, `Genie Chat`, `Chat History`, `Restaurants`, `My Orders`, `Favourites`, `My Profile`), responsive mobile slide-out drawer.
- **Sticky Top Bar (`App.tsx`):** Mobile menu button, `Cravely AI · Twiggy Genie` title, clickable diet/city/allergen safety pill (opens `/app/profile`), responsive `Cart` drawer toggle (`< xl`) with item badge, `API Keys` pill (BYOK indicator dot), `MCP Token` pill, sign-out button.
- **Right Utility Panel (`App.tsx` + `LiveOrderCard.tsx`):** Collapsible slide-over drawer on mobile/tablet (`< xl`), persistent `360px` sidebar on desktop. Includes `Live Cart` (empty-state illustration + `Explore restaurants` CTA, separate Delivery fee & GST rows, budget warnings, preview invalidation notice, compact `#XXXXXX` confirmation ID, > ₹2,000 checkbox), active-only 3-state `LiveOrderCard` progress tracker (green checkmarks for completed, highlighted blue ring for current, grey dots for upcoming, ETA range & latest update time — automatic backend SSE progression, no customer `Step Sim` button), and `Recent Orders`.
- **Modals:** `ApiKeysModal` (browser-only `localStorage` BYOK modal) and `McpTokenModal` (loading spinner, regenerate support, 7-day expiry timestamp, dynamic production `/mcp` URL, `Copy Token`, `Copy JSON`).

## Accessibility & States
- Every page provides loading, empty, error/retry, and success states.
- Auth redirects preserve deep-link destination via `?next=/app/*` and never clear sessions on transient non-`401` errors.
- Forms include semantic labels, validation constraints, `autoComplete` hints on password inputs, and keyboard-accessible card triggers (`Enter` / `Space`).
