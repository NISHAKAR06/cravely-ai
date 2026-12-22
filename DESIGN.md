---
noteId: "8137eff0fe3311f193c08176fd34c530"
tags: []

---

# Gemini Google Design System — Cravely AI · Twiggy Genie

> Adapted from [Inspo](https://github.com/Nutlope/inspo) (`gemini-google-com`). Reference material for intentional light-mode design decisions: adapt, don't copy.
> Source: https://gemini.google.com · Mode: **light** · Macrostructure: **Conversational AI Assistant**

## Tone & Aesthetic
Clean, spacious, calm light-mode AI studio with a prominent pill-shaped prompt composer, minimal monochrome surfaces, and a restrained blue accent palette (`#0d55d4` primary, `#07327c` ink, `#74a4e4` soft accent). High clarity, generous whitespace, zero visual clutter.

## Color Tokens
| Token | Hex | Role |
|---|---|---|
| `--surface-canvas` | `#ffffff` | Primary background canvas |
| `--surface-subtle` | `#f0f4f9` | Secondary panels, chips, user message bubble |
| `--surface-hover` | `#e8eef7` | Interactive hover surface |
| `--border-hairline` | `#e0e3e7` | Crisp subtle borders |
| `--accent-primary` | `#0d55d4` | Primary action, active states, focus ring |
| `--accent-ink` | `#07327c` | High-contrast accent text & headings |
| `--accent-soft` | `#74a4e4` | Soft gradient/highlight accent |
| `--text-primary` | `#1f1f1f` | Main readable body ink |
| `--text-muted` | `#5f6368` | Secondary labels & metadata |
| `--text-subtle` | `#828485` | Hints & placeholders |
| `--border-muted` | `#b7b9bc` | Disabled/secondary outlines |

## Typography
- **Display / Headings:** `Google Sans`, `Inter`, `system-ui`, `Arial`, sans-serif (weights `500–700`, tight tracking)
- **Body:** `Inter`, `system-ui`, `Arial`, sans-serif (`14–16px`, line-height `1.5`)
- **Mono (Tool traces / MCP JSON):** `ui-monospace`, `SFMono-Regular`, `Menlo`, monospace

## Spacing & Radii
- **Base step:** `4px` (`8px` · `16px` · `24px` · `32px` · `40px` · `60px`)
- **Radii:** Pill (`50px` / `9999px`) for prompt bar, CTAs, and status chips; `20px–24px` for studio cards & modals; `0px` for seamless header/panel edges
- **Max content width:** `1440px`

## Key UI Components
- **Sticky Light Top Bar:** Brand mark + live `/mcp` status dot + profile shield chip + `API Keys` & `MCP Token` pill buttons
- **Conversational Center Canvas:** Spacious white welcome hero with prompt-suggestion pills, user pill bubbles (`#f0f4f9`), clean assistant prose with subtle collapsible tool-call trace accordions
- **Prominent Pill Prompt Composer:** Elevated white rounded-full (`50px`) bar with subtle shadow and `#0d55d4` circular send button
- **Minimal Right Utility Panel:** Crisp `#f8fafd` / `#f0f4f9` Live Cart & Order Tracker card stack with clear safety status badges and preview-to-place confirmation flow

