# GUI Dashboard — Implementation Plan

## Stack Decision

**Next.js 15 + TypeScript + Tailwind CSS**, deployed via Docker. Connects directly to Supabase from server components — no separate API layer.

Design system sourced from `Design_Inspo.MD` (Outreach Board). Visual tokens, layout patterns, and interaction decisions are lifted directly from that reference. Domain logic and data models are JHA-specific.

| Technology | Role |
|---|---|
| Next.js 15 (App Router) | Framework — SSR, Server Components, Server Actions |
| React 19 | UI runtime |
| TypeScript 5 | Type safety |
| Tailwind CSS 3 | All styling — dark zinc aesthetic, no component library |
| Lucide React | Icons |
| Recharts | Charts (funnel, bar, histogram) |
| Supabase JS v2 | Postgres client — reads from `jobs`, `job_evaluations`, `openclaw_agent_runs` |
| Docker | Production container — multi-stage build, port 3000 |

---

## Resolved Decisions

| # | Question | Decision |
|---|---|---|
| 1 | Read-only or write-back? | Phase 1 read-only. Phase 2 adds bookmarking + notes. |
| 2 | Where does it run? | Same repo under `dashboard/`. Deploy anywhere via Docker + nginx reverse proxy + CNAME or public IP. |
| 3 | Framework? | Next.js — user switched from Streamlit after seeing the UI. |
| 4 | Location in repo? | `dashboard/` subdirectory. |
| 5 | Package manager? | npm. |

---

## Status Color Map (central file — `dashboard/lib/ui/status-styles.ts`)

All enum → color mappings live here. Components never hardcode colors.

| Value | Badge classes |
|---|---|
| `QUALIFIED` / `pass` / `evaluated` | `bg-green-950 text-green-400` |
| `AMBIGUOUS` / `ambiguous` / `in_progress` | `bg-amber-950 text-amber-400` |
| `DISQUALIFIED` / `discard` / `error` | `bg-red-950 text-red-400` |
| `pending` | `bg-blue-950 text-blue-400` |
| `skipped` / `not_run` / `not_ready` | `bg-zinc-800 text-zinc-400` |

---

## Pages

### 1. Funnel
- Source: `jobs` table aggregated server-side
- Metric cards: Total Fetched, Passed Pre-filter, Agent Evaluated, Qualified
- Horizontal bar chart — funnel stages with count + conversion %
- Pre-filter discard breakdown by reason code

### 2. Approved Jobs
- Source: `v_openclaw_ranked_jobs`
- Ranked table: QUALIFIED → AMBIGUOUS, sorted by `ats_score` desc
- Filter toolbar: ATS source, date range
- Slide panel: full JD, 5 dimension scores, reasoning summary, strengths/gaps, risk flags, apply link

### 3. All Jobs
- Source: `jobs` table
- Filter toolbar: ATS source, date range, prefilter decision, final bucket, company search
- Sortable columns
- Slide panel: same component reused from Approved Jobs

### 4. Run History
- Source: `openclaw_agent_runs`
- Table: timestamp, model, status, input/evaluated/qualified/error counts, duration

### 5. Analytics
- Vertical scroll of labeled sections (not tabs)
- Section 1 — Overview: 6 metric stat cards
- Section 2 — Funnel: conversion % bar chart + jobs added per day time series
- Section 3 — Scoring: ATS score distribution (histogram by decision), dimension averages bar chart
- Section 4 — Discovery: top missing skills, top qualified companies

---

## Filters

| Filter | Pages | Source column |
|---|---|---|
| ATS Source | Approved, All Jobs, Analytics | `jobs.source` |
| Date Added | All pages with tables | `jobs.date_added` |
| Pre-filter Decision | All Jobs | `jobs.prefilter_decision` |
| Final Bucket | All Jobs | `jobs.final_bucket` |
| Company search | All Jobs | `jobs.company_name` (ilike) |

---

## Phase 1 Chunks (read-only, TDD on all utility/data logic)

| Chunk | Scope | Key deliverables |
|---|---|---|
| **1** | Project scaffold | `dashboard/` Next.js init, Tailwind dark config, Supabase server + browser clients, status color map + tests, `TableSkeleton` + `EmptyState` primitives |
| **2** | Shell + navigation | Root layout (fixed sidebar + scrollable main), sidebar nav (5 pages), page header component |
| **3** | Funnel page | Metric cards, funnel bar chart, pre-filter breakdown chart |
| **4** | Approved Jobs page | Table + filter toolbar + slide panel (job detail with scores + JD) |
| **5** | All Jobs page | Extended filter toolbar, sortable columns, reused slide panel |
| **6** | Run History page | Agent run log table with duration column |
| **7** | Analytics page | 4 vertical sections with Recharts charts |

---

## Design Tokens (from Design_Inspo.MD)

```
Page background:    bg-zinc-950
Sidebar:            bg-zinc-900 border-r border-zinc-800
Card / table shell: rounded-lg border border-zinc-800 bg-zinc-900/50 overflow-hidden
Primary text:       text-zinc-100
Muted text:         text-zinc-400 / text-zinc-500
Accent (actions):   indigo-600 / indigo-500 (hover)
Input:              h-7 bg-zinc-800 border-zinc-700 text-xs
Table header:       text-xs font-medium uppercase tracking-wider text-zinc-500
Table row hover:    hover:bg-zinc-800/30 transition-colors
```

---

## File Layout

```
dashboard/
├── app/
│   ├── layout.tsx              # shell — sidebar + main
│   ├── page.tsx                # redirect → /funnel
│   ├── funnel/page.tsx
│   ├── approved/page.tsx
│   ├── jobs/page.tsx
│   ├── runs/page.tsx
│   └── analytics/page.tsx
├── components/
│   ├── layout/
│   │   └── Sidebar.tsx
│   ├── ui/
│   │   ├── Badge.tsx           # status badge — reads from status-styles.ts
│   │   ├── EmptyState.tsx
│   │   ├── SlidePanel.tsx
│   │   └── TableSkeleton.tsx
│   └── [feature]/              # per-page client components
├── lib/
│   ├── supabase/
│   │   ├── server.ts           # server-side client
│   │   └── client.ts           # browser client
│   ├── ui/
│   │   └── status-styles.ts    # single source for all enum → color maps
│   └── utils/
│       └── transforms.ts       # pure data helpers (tested)
├── .env.local                  # SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY
├── Dockerfile
├── docker-compose.yml
├── next.config.ts
├── tailwind.config.ts
└── tsconfig.json
```

---

## Notes

- `lib/` is gitignored at the repo root level — this `lib/` lives inside `dashboard/` so it is not affected
- Supabase reads happen in Server Components (`page.tsx`) — no client-side fetching in Phase 1
- Multi-user support out of scope for V1
