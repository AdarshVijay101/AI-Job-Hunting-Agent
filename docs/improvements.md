# Pipeline Improvement Ideas

Captured from design review — not yet prioritized or scheduled.

---

## LLM Cost

### 1. Prompt Caching
**What:** The system prompt + resume text is identical for every job evaluated in a single run. Providers like Anthropic support caching the system prompt so you pay full token price once and ~10% for all subsequent calls in the same run.

**Impact:** High — directly proportional to jobs per run. With 50 jobs, this cuts input token cost by ~90% for the repeated portion.

**Effort:** Low — no architecture change needed, just add `cache_control` headers to the API call.

---

### 2. Two-Stage LLM Call (Profile Metadata Gate First)
**What:** Currently the LLM extracts full proof rows (10 requirement matches, scores, reasoning) even for jobs that immediately fail on profile metadata grounds (sponsorship conflict, "no OPT", citizenship requirement). Those proof rows are worthless — the job is DISQUALIFIED regardless.

Split into two calls:
- **Call 1 (cheap):** Profile metadata gate check only. Does the JD conflict with the candidate's work authorization, ITAR status, or clearance? If yes → DISQUALIFIED immediately, skip Call 2.
- **Call 2 (full):** Only for jobs that passed Call 1. Full proof extraction, dimension scores, requirement matches.

**Impact:** High for candidates with restrictive authorization constraints (OPT, H1B holders) — potentially eliminates 20–40% of full LLM calls.

**Effort:** Medium — requires splitting the prompt and adding a lightweight first-pass schema.

**Relationship to pre-filter:** Pre-filter catches phrase-exact matches cheaply before any LLM call. Call 1 catches nuanced/paraphrased cases the pre-filter misses. Call 2 runs only on genuinely viable jobs.

---

### 3. Two-Tier Model Evaluation
**What:** Run a cheap/fast model first to do a quick pre-score (dimension scores only, no proof rows). Only jobs scoring above a threshold (e.g. 40+) get the full proof extraction call with the primary model.

**Impact:** Medium — saves cost at scale by throwing away obvious mismatches before spending full tokens.

**Effort:** Medium — requires a second model config and a lightweight scoring-only prompt.

---

## LLM Reliability

### 4. JSON Mode / Structured Outputs
**What:** Most providers (OpenAI, Anthropic, Gemini) support a native JSON output mode that forces valid JSON regardless of model behavior. Eliminates schema validation failures caused by models omitting required fields or wrapping output in markdown fences.

**Impact:** High — eliminates the entire class of `schema_error` evaluation failures seen with models like DeepSeek.

**Effort:** Low — provider-level flag, no prompt changes needed.

---

### 5. Per-Job Retry on Schema Failure
**What:** Currently a single schema or parse failure marks the job as `error` and it stays that way until the next full cycle. Add one silent retry with a slightly higher temperature to recover transient failures automatically.

**Impact:** Medium — reduces manual intervention and jobs stuck in error state between cycles.

**Effort:** Low — a simple retry loop around the LLM call in the orchestrator.

---

## LLM Quality

### 6. Two-Pass Requirement Extraction
**What:** Currently the LLM does everything in one shot — extract requirements from JD, match each against resume, generate evidence quotes, assign scores, produce reasoning. Splitting into two narrower calls reduces hallucination:
- **Pass 1:** Extract a structured list of requirements from the JD only.
- **Pass 2:** For each requirement, match against the resume with evidence.

**Impact:** Medium — narrower tasks per call improve schema compliance and evidence quality.

**Effort:** High — requires redesigning the prompt, schema, and orchestrator flow.

---

### 7. Chain-of-Thought for Hard Gate Detection
**What:** Force the LLM to reason through hard gate detection step by step before outputting the boolean, rather than outputting `hard_disqualifier: true/false` directly. Hard gates are the highest-stakes decision and currently the most inconsistently evaluated across models.

**Impact:** Medium — improves accuracy on the most consequential field in the evaluation.

**Effort:** Low — prompt change only, no schema or code changes needed.

---

## Summary Table

---

## Pipeline

### 8. Normalise `posted_at` into a Proper Date Column
**What:** `posted_at` is currently stored as raw text from Apify (inconsistent formats: `"2 days ago"`, `"June 3"`, `"2026-05-28"`). This prevents reliable sorting by actual posting date. Normalising it to a `date` or `timestamptz` column during insert would allow the pending jobs queue to prioritise truly fresh postings over recently-fetched-but-old ones.

**Impact:** Medium — improves job freshness ordering; currently we sort by `date_added` (fetch time) as a proxy, which is good enough but not exact when Apify occasionally surfaces older listings.

**Effort:** Medium — requires a new migration, normalisation logic in the inserter, and handling the variety of date string formats Apify returns per source.

---

## Schema

### 9. Relax `requirement_type` to `str`
**What:** `requirement_type` on `LLMRequirementMatch` is currently a strict `Literal[...]` enum. Any value the LLM invents that isn't in the list (e.g. `"PLATFORM"`, `"FRAMEWORK"`, `"DATABASE"`) causes a schema validation error and marks the entire job evaluation as failed. Since `requirement_type` is a display/filter field only and never used in the scoring formula, there is no correctness reason to hard-gate it. Changing it to `str` (with the existing importance/type swap validator retained) means new types flow through to the proof drawer without any code change.

**Impact:** Medium — eliminates a recurring class of schema errors as the model encounters new role types (cloud, embedded, non-technical, etc.).

**Effort:** Low — one-line type change in `LLMRequirementMatch`; prompt already lists known types as examples so model guidance is unchanged.

---

## Dashboard

### 10. Light Mode / Dark Mode Toggle ✅ Done
**What:** Add a theme toggle that flips a `dark` class on `<html>` and persists preference to `localStorage`. Requires adding `darkMode: 'class'` to Tailwind config and adding semantic dark/light pairs (`dark:bg-zinc-900 bg-white`, etc.) across all ~15–20 component files.

**Impact:** Low — cosmetic preference feature.

**Effort:** Medium — mechanical but wide-surface find-and-replace across all components.

**Implementation:** Used Tailwind v4 `@custom-variant dark` in `globals.css`. Inline `<script>` in `layout.tsx` applies the `dark` class before first paint (defaults to dark, no flash). `ThemeToggle` component in the sidebar is a sliding switch with a "Dark mode" label — each browser remembers its preference independently via `localStorage`. All 15 components updated with light base + `dark:` prefixed variants. Badge colors updated for both themes. Commits `66e298c` + `d069954`.

---

### 11. Switch to Full Light Mode ✅ Superseded by #10
**What:** Replace all dark Tailwind classes with light equivalents globally (e.g. `bg-zinc-900` → `bg-white`, `text-zinc-200` → `text-zinc-800`). Simpler than a toggle — single pass, no dual-theming. Alternatively, use a `prefers-color-scheme` CSS media query in `globals.css` to respect OS setting automatically with zero per-component changes.

**Impact:** Low — cosmetic preference feature.

**Effort:** Low (OS media query approach) / Medium (full class replacement).

**Status:** Superseded — the toggle (#10) provides both light and dark, which is strictly better given that different users (e.g. owner vs. manager) may have different preferences.

---

### 13. Server-Side Pagination
**What:** Supabase PostgREST enforces a hard 1000-row cap per query (free plan cannot raise this). The dashboard currently fetches all rows client-side and paginates in memory — once the jobs table exceeds 1000 rows, pages silently show incomplete data. **Already occurring:** Approved Jobs hit 847 rows within one week of use — the cap will be breached imminently.

Affects all five table pages: Approved Jobs, All Jobs, ATS Summary, Runs, and any future pages.

**Impact:** High — prevents silent data truncation as jobs accumulate (800+ new jobs/day at current config).

**Effort:** Medium — requires updating all 5 page server components and the Pagination component. Sort state and page state must move from in-memory React state into URL search params so the server component can apply them to the Supabase query.

**Relationship to cleanup page:** Server-side pagination handles the query limit. The cleanup page keeps underlying table sizes manageable so offset queries stay fast at depth. Both are needed at scale.

**Relationship to Application Tracker (#14):** QUALIFIED and AMBIGUOUS jobs currently have no cleanup path — they accumulate unboundedly. #14 unlocks a cleanup rule for acted-on approved jobs. Without it, even with server-side pagination the Approved Jobs table grows without bound.

**Implementation:** Applied to `/jobs`, `/approved`, and `/ats-summary` pages. Server components read all URL params (filters + sort + page + page_size) via `parseJobsParams` / `parseApprovedParams` / `parseAtsSummaryParams` pure utility functions. Supabase queries use `.range()` for the page slice and `{ count: 'exact', head: true }` for the total. For `/jobs`, evaluations are fetched only for the current page's job IDs (`.in('job_id', ids)`). Client table components replaced `useMemo` filter/sort with `router.replace()` on every interaction; text search debounced 300 ms to avoid a server round-trip per keystroke. Streaming export routes at `/api/jobs/export`, `/api/approved/export`, `/api/ats-summary/export` batch-fetch all matching rows in 1,000-row chunks and return `text/csv`. Page size options changed to 25/50/100. Fixed a `Pagination` component bug where `onPageSize` and `onPage(1)` were both called on size change, causing the second call to overwrite the URL with stale state. Commits on `dev-phase2.1`.

---

#### Pagination approach: Offset vs Cursor

**Offset-based** (`LIMIT 20 OFFSET page * 20`) — simple, supports "jump to page N" UI, familiar. Gets slower at depth (Postgres scans past rows before returning results). At 5000 rows / 20 per page = 250 pages, worst-case offset is 4980 — fast with proper indexes, but degrades linearly at scale. Also has an instability bug: if new rows are inserted while browsing page 3, rows shift and one gets missed or double-counted.

**Cursor-based** (`WHERE evaluated_at < :cursor ORDER BY evaluated_at DESC LIMIT 20`) — O(1) regardless of depth, stable under inserts. Tradeoff: no "jump to page N" — only next/prev. Becomes complex when sorting by non-monotonic columns (e.g. `ats_score` has many duplicates, making the cursor ambiguous).

**Verdict:** Offset-based is the right call for this dashboard. Multi-column sorting (score, date, company, bucket) makes cursor-based genuinely hard to implement correctly. At realistic table sizes with the cleanup page active, offset depth never becomes a real bottleneck.

**Key detail:** Every paginated query must use a stable tiebreaker (e.g. `ORDER BY date_added DESC, id DESC`). Without it, rows shift between pages on re-render and records are missed or doubled.

---

#### Export strategy at scale

With server-side pagination, the client table only holds the current page (20 rows). `handleExport()` currently calls `exportToCsv(filtered, ...)` on the in-memory array — this breaks completely under Option B.

**How generic applications handle export:**
- **<50k rows:** Dedicated streaming API route. Server fetches all matching rows (batching Supabase queries internally: 0–999, 1000–1999, etc.) and pipes each batch into a `ReadableStream` response. Never buffers all rows in memory at once. Client triggers it with `window.location.href = '/api/export/approved?...filters'` and the browser downloads as it streams.
- **>500k rows:** Background job — kick off, get notified when done. Overkill here.

**For this codebase:** streaming export API routes are the right approach. Filters are already synced to URL params (via `router.replace`), so the export route receives the same filter state the display uses.

---

#### Option A — fetchAll with `.range()` batching

A helper that loops range calls (0–999, 1000–1999, etc.) until it gets an empty page, then combines results. Keeps all rows in memory. Works with the existing client-side pagination component unchanged.

**Tradeoff:** Defers the problem rather than solving it. N Supabase round trips instead of one, and memory pressure still grows with the table. Gets progressively slower as data accumulates — not a scalable fix.

#### Option B — True server-side pagination ✅ Recommended

Page components only fetch the current page's rows from Supabase. Pass `page` and sort state (from URL search params) into the query with `.range()` and `ORDER BY`. Never loads more than 20 rows at a time. Fast at any scale.

**Implementation:** Replace `.select("*").execute()` with `.select("*", { count: "exact" }).range(offset, offset + pageSize - 1).execute()` in each server component. Thread `totalCount` into the Pagination component instead of deriving it from data length. Move sort column + direction from React state into URL search params. Add streaming `/api/export/*` routes for the export button.

---

## Product / Multi-User Readiness

This section tracks blockers for deploying the system for more than one user. Items marked ✅ Done are implemented and in production.

---

### 15. Authentication & Access Control ✅ Done (Phase 2.2)

**What was added:**
- Supabase Auth (email/password) integrated via `@supabase/ssr` in `dashboard/middleware.ts`. Every request calls `getUser()` which re-validates the JWT with the Supabase server. Unauthenticated requests to any `app/` page redirect to `/login`; unauthenticated API calls return 401. `/api/auth/*` is exempted from the 401 guard so the PKCE callback route is reachable before a session exists.
- Dashboard switched from `SUPABASE_SERVICE_ROLE_KEY` to `NEXT_PUBLIC_SUPABASE_ANON_KEY` + user JWT cookie. RLS on all six tables enforces row-level ownership (`auth.uid() = user_id`). Views use `security_invoker = true`.
- Session inactivity timeout (default 2 hours) enforced in middleware via `jha_last_active` cookie; configurable via `SESSION_INACTIVITY_TIMEOUT_MINUTES` env var.
- Login page with inline "Forgot password?" toggle — calls `resetPasswordForEmail()` with `redirectTo: /api/auth/callback` (PKCE); shows confirmation once email is sent.
- PKCE callback route (`/api/auth/callback`), password reset page (`/auth/reset-password`), and logout API route added.
- PII consent gate: activating a resume profile requires explicit user consent. `POST /api/resumes/[id]/activate` requires `{ consent: true }` in the request body; rejects with 400 otherwise. Consent timestamp written to `resume_versions.consent_given_at`. Frontend shows a modal disclosing that resume text will be sent to a third-party AI provider before the activate API call fires.

---

### 16. API Error Response Sanitization ✅ Done

**What:** All `/api/*` routes currently proxy raw Supabase error messages directly into the HTTP response body. Supabase/PostgREST error payloads include table names, column names, constraint names, and sometimes query fragments (e.g. `'duplicate key value violates unique constraint "jobs_listing_link_key"'`). This gives an unauthenticated caller a free schema map.

**Impact:** Medium — eliminates information leakage that aids schema enumeration. No functional change for legitimate callers.

**Effort:** Low — a one-line change per API route file (there are currently ~7 routes). Add a shared `handleDbError()` utility in `lib/utils/` to keep it consistent.

**Implementation:** All Next.js API routes now catch Supabase/DB errors, log them server-side, and return only generic strings to the caller (e.g. `"Database error"`, `"Failed to update"`). Raw Supabase error objects never reach the HTTP response body.

---

### 17. HTTPS / TLS Enforcement ✅ Done

**What:** Next.js serves HTTP — it does not terminate TLS. The app has no mechanism to force HTTPS redirects or set `Strict-Transport-Security` headers. For any deployment beyond localhost, TLS must be provided by a reverse proxy layer (nginx, Caddy, Traefik, or a cloud load balancer).

**Impact:** Critical for any deployment outside of localhost.

**Effort:** Low — header config is a one-liner in `next.config.js`. Reverse proxy setup is an infrastructure/deployment concern, not a code change.

**Implementation:** `next.config.ts` sets HSTS, `X-Frame-Options: DENY`, `X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy`, and CSP headers. CSP includes `'unsafe-eval'` in development only (required for webpack HMR / React Fast Refresh); production CSP is strict. `docker-compose.yml` and `nginx/nginx.conf` provide a TLS-terminating nginx proxy under `profiles: ["prod"]` (HTTP→HTTPS redirect + proxy to `jha-dashboard:3000`).

---

### 18. Multi-Resume / Multi-Profile Support 🔄 In Progress (Phase 2.2)

**What:** The scoring engine is hardcoded to evaluate against a single "active" resume (`resume_versions` table with a single row). The profile flags (`config/profile.yaml`) are a single flat file. For a product serving multiple users, each user needs their own resume(s) and eligibility profile.

**Current architecture assumes:**
- One resume in `resume_versions` (the `resume_id` used in all evaluations is the only row)
- One `profile.yaml` on the filesystem (not in the database)
- All jobs in the `jobs` table belong to one user

**What changes for multi-user:**
- `profile.yaml` contents move into a `user_profiles` table with a `user_id` FK
- `resume_versions` gets a `user_id` column; the active resume for each user is selected by `user_id`
- `jobs`, `job_evaluations`, and `ats_requirement_matches` all need a `user_id` or `tenant_id` column
- Supabase Row-Level Security (RLS) policies must be added to all tables so each user can only read/write their own rows
- The `SUPABASE_SERVICE_ROLE_KEY` bypasses RLS — it must stay backend-only; the dashboard must switch to using the per-user JWT (from Supabase Auth) for all client-initiated reads

**Impact:** High — architecturally significant; this is the largest single change required to turn the system into a product.

**Effort:** High — requires schema migrations on 5 tables, RLS policy authoring, auth integration (#15), and updates to the Python pipeline to write `user_id` on every insert.

**Progress (Phase 2.2):** Schema layer complete — `user_id` FK added to all 6 tables, existing rows backfilled, `UNIQUE(listing_link, user_id)` and `UNIQUE(user_id, key)` constraints in place, RLS enabled on all tables with ownership policies, all 5 views recreated with `security_invoker = true`, analytics RPCs parameterised by `user_id`, dashboard switched to anon key + user JWT. Remaining: thread `user_id` through the Python pipeline (inserter, deduplicator, orchestrator, config loader) — tracked as Week 3 in `phase2_plan.md`.

---

### 19. Job Search Configuration UI ✅ Done

**What:** Search terms (`titleSearch`), excluded titles (`titleExclusionSearch`), and target locations (`locationSearch`) are currently configurable only through the OpenClaw agent's `~apify-titles`, `~apify-exclude-titles`, and `~apify-locations` commands — which require the user to understand the agent interface. For a product, these should be configurable in the dashboard itself.

**Impact:** Medium — significantly improves usability for non-technical users who don't have access to the OpenClaw agent interface.

**Effort:** Medium — new page + API route + DB writes.

**Implementation:** Config moved entirely off the filesystem into a `pipeline_config` Supabase table (three rows keyed `apify`, `pipeline`, `profile`, each holding a JSONB blob). Both the Python pipeline (`src/config_loader.py`) and the Next.js dashboard read from and write to this table. The Settings page (`/settings`) has three collapsible `SectionCard` components — Apify (search terms, excluded titles, locations, extra run inputs), Pipeline (LLM settings, job limits, concurrency), and Profile (eligibility flags). Each section has its own Save button that calls `PATCH /api/config/[key]` and triggers `router.refresh()`. `actor_id` is kept as a constant in `apify_client.py` since it is coupled to field normalization. `phrase_lists.yaml` remains file-based. Legacy `config/agent.yaml`, `config/pipeline.yaml`, and `config/profile.yaml` are superseded but kept for reference.

Multi-tenant hardening (Phase 2.2): `PATCH /api/config/[key]` switched from `update` to `upsert` (on conflict `user_id,key`) so new users' first save creates their rows rather than silently doing nothing. All reads and writes are explicitly scoped by `user_id` in addition to RLS. New-user onboarding: Settings page detects when none of the three config keys exist for the current user and shows a setup banner explaining that defaults are not saved and pipeline runs will fail without explicit saves. Each section card shows "Not saved yet" (amber) vs "Last saved <date>" in its header so users can see their setup state at a glance. `timeRange` and `datePostedAfter` are mutually exclusive in Apify — the Time Range input is disabled with an amber note when `datePostedAfter` is present in the extra fields JSON, and `timeRange` is excluded from the saved payload in that case.

---

### 14. Application Tracker ✅ Done

**What:** `application_stage` column on `jobs` with 7 values: `saved` (default), `applied`, `interviewing`, `offered`, `rejected`, `withdrawn`, `not_applied`. Editable from the dashboard; surfaced across all three table pages and the ProofDrawer.

**Stages:**
```
saved → applied → interviewing → offered
                              → rejected
     → not_applied (decided not to pursue after review)
     → withdrawn
```

**What was built:**
- **Schema:** `add_application_stage.sql` adds the column with a `CHECK` constraint. `update_ranked_jobs_view.sql` and `update_ats_summary_view.sql` add `application_stage` (and `notes`) to the two dashboard views.
- **API:** `PATCH /api/jobs/[id]` — accepts `{ application_stage?, notes? }`, validates stage against the allowlist, masks DB error strings.
- **Approved Jobs:** Inline editable stage `<select>` in each table row (optimistic update, reverts on error). Stage filter in toolbar (server-side). Editable notes `<textarea>` in slide panel (300 ms debounce, "Saved" flash).
- **All Jobs / ATS Summary:** Read-only stage badge using colour-coded styles (`saved`→indigo, `applied`→blue, `interviewing`→amber, `offered`→green, `rejected`→red, `withdrawn`/`not_applied`→gray).
- **ProofDrawer:** Displays notes read-only in the header when non-empty.
- **Cleanup page:** New "Terminal Applications" rule — prunes `rejected | withdrawn | not_applied` jobs older than N days (default 30). Own counter and Delete button, same UX as existing rules.

**Impact:** High — permanently solves approved job accumulation; also gives the user a lightweight CRM layer on top of the pipeline.

---

### 12. Dashboard Data Cleanup Page ✅ Done
**What:** A dedicated dashboard page (sidebar: "Cleanup") that lets the user delete stale job records on demand with configurable retention intervals per rule type. Prevents unbounded table growth as the pipeline runs daily (estimated 800+ new jobs/day at current Apify config).

Rules (fixed scope — Qualified and Ambiguous jobs are never touched):
- **Pending/unprocessed jobs** older than N days (`agent_status = 'pending'` or `not_ready`)
- **Disqualified jobs** older than N days (`final_bucket = 'DISQUALIFIED'`)
- **Skipped jobs** older than N days (`agent_status = 'skipped'`)
- **Error jobs** older than N days (`agent_status = 'error'`)

Each rule type has its own interval input (default suggestions: pending=7d, disqualified=14d, skipped=7d, error=3d). The page shows a live preview count ("X rows will be deleted") before the user confirms. Deletion is a server action that issues a `DELETE` with a date filter.

Optionally: add a CSV export retention policy that auto-deletes `outputs/openclaw_export_*.csv` files older than N days, keeping the last N exports.

**Impact:** Medium — prevents storage bloat and keeps Supabase query performance stable at scale.

**Effort:** Medium — new page + API route + 4 server actions + preview counts.

**Implementation:** `GET /api/cleanup/preview` returns row counts for all 4 rules simultaneously. `DELETE /api/cleanup` executes one rule with a cutoff date computed in JS. `CleanupPage` component uses a two-step Delete → Confirm flow to prevent accidents, with live count refresh after each deletion. CSV export cleanup not implemented (deferred — low priority). Commit `d069954`.

---

## Apify Cost Controls

Controls for shared Apify quota. Ranked by implementation priority.

---

### 20. MaxItems Ceiling

**What:** Hard-cap the number of jobs Apify fetches per run at the server level. Users can configure `maxItems` in Settings (e.g. up to 500), but `config_loader.py` silently clamps any value above the ceiling before passing it to the Apify actor. Users cannot exceed the cap regardless of what they set.

**Impact:** High — prevents any single user from burning the shared Apify quota in one run.

**Effort:** Low — one line in `config_loader.py`. The ceiling value (`APIFY_MAX_ITEMS_CEILING`) is an env var on the server.

**Where it lives:** `src/config_loader.py` (clamp on read) + `.env` / `docker-compose.yml` (ceiling value).

---

### 21. Per-User Run Cooldown

**What:** Before spawning a pipeline subprocess, FastAPI queries `pipeline_runs` for the user's most recent `started_at`. If `now − last_run < cooldown` (e.g. 6 hours), return 429 with a message specifying the exact time the next run is available ("Next run available at 14:32"). Dashboard surfaces this time so users can plan around it.

**Impact:** High — prevents rapid retries and burst usage that drain quota within minutes.

**Effort:** Low — one DB query + timestamp comparison in `src/api/server.py` before the concurrent-runs guard.

**Where it lives:** `src/api/server.py` + dashboard `RunButton` error handling.

---

### 22. Daily Run Cap

**What:** Count rows in `pipeline_runs` where `started_at > now − 24h` for the requesting user. If count ≥ cap (e.g. 2), return 429. Cooldown (#21) prevents rapid retries; the daily cap is the hard ceiling even if the cooldown resets between attempts.

**Impact:** Medium — backstop for users who hit the cooldown, wait, and try again repeatedly.

**Effort:** Low — one additional aggregation query in the same server.py guard block.

**Where it lives:** `src/api/server.py` (same guard block as #21).

**Note:** Both #21 and #22 should be deployed together — cooldown handles the spacing, daily cap handles the absolute ceiling.

---

### 23. Per-User Apify Tokens

**What:** Add an optional `apify_token` field to the `apify` row in `pipeline_config` (Settings UI → Apify section). When present, `apify_client.py` uses the user's own token instead of the server's shared `APIFY_TOKEN`. Users who provide their own key bypass the shared quota entirely.

**Impact:** High for power users — completely eliminates their load on the shared quota; they pay their own Apify bill.

**Effort:** Medium — Settings UI field + `apify_client.py` to prefer user token over env-var fallback + docs update.

**Where it lives:** `dashboard/app/settings/` (new field) + `src/fetch/apify_client.py` (token priority).

---

### 24. Global Shared Fetch (Future — 50+ Users)

**What:** A single Apify run per search-term cluster, shared across users with overlapping search parameters. Results land in a staging table; each user's pipeline reads from the shared pool rather than triggering their own Apify run. Saves ~70–80% of Apify cost when searches overlap significantly.

**Impact:** Very High at scale — but only worthwhile when the overlap is measurable (needs analytics on user search terms first).

**Effort:** High — new architecture: shared fetch scheduler, staging table, per-user result routing, staleness handling.

**When to revisit:** When the user base exceeds 50 and search-term analytics show >50% overlap. For 10 users, per-user controls (#20–23) are sufficient and far simpler.

**Tradeoffs:**
- Staleness — shared pool is only as fresh as the last global fetch; fast-changing listings may be missed
- Search divergence — "ML Engineer NYC" ≠ "Backend Austin"; coarse clustering loses precision
- Complexity — you become a job aggregator, not just a pipeline tool

---

### Search Quality Signal (Product Feature)

After a few weeks of data, surface the `pass-through rate` in the Analytics page: what percentage of fetched jobs survive pre-filter and reach QUALIFIED. If it's low (e.g. 5%), the user's search terms are too broad. Prompting users to tighten their searches reduces Apify cost indirectly without any quota enforcement.

---

## Summary Table

| # | Improvement | Impact | Effort | Type | Status |
|---|---|---|---|---|---|
| 1 | Prompt caching | High | Low | Cost | Pending |
| 2 | Two-stage LLM call (profile gate first) | High | Medium | Cost + Quality | Pending |
| 3 | Two-tier model evaluation | Medium | Medium | Cost | Pending |
| 4 | JSON mode / structured outputs | High | Low | Reliability | Pending |
| 5 | Per-job retry on schema failure | Medium | Low | Reliability | Pending |
| 6 | Two-pass requirement extraction | Medium | High | Quality | Pending |
| 7 | Chain-of-thought for hard gates | Medium | Low | Quality | Pending |
| 8 | Normalise posted_at to date column | Medium | Medium | Pipeline | Pending |
| 9 | Relax requirement_type to str | Medium | Low | Reliability | Pending |
| 10 | Light/Dark mode toggle | Low | Medium | Dashboard | ✅ Done |
| 11 | Switch to full light mode | Low | Low–Medium | Dashboard | ✅ Superseded by #10 |
| 12 | Dashboard cleanup page | Medium | Medium | Dashboard | ✅ Done |
| 13 | Server-side pagination (fix 1000-row cap) | High | Medium | Dashboard | ✅ Done |
| 14 | Application Tracker (stage tagging for approved jobs) | High | Medium | Dashboard | ✅ Done |
| 15 | Authentication & Access Control | Critical | Medium | Product | ✅ Done |
| 16 | API error response sanitization | Medium | Low | Product / Security | ✅ Done |
| 17 | HTTPS / TLS enforcement | Critical | Low (infra) | Product / Security | ✅ Done |
| 18 | Multi-resume / multi-profile support | High | High | Product | 🔄 In Progress |
| 19 | Job search configuration UI | Medium | Medium | Product / UX | ✅ Done |
| 20 | MaxItems ceiling (env-var cap, clamp in config_loader) | High | Low | Cost / Apify | Pending |
| 21 | Per-user run cooldown (e.g. 6h between runs) | High | Low | Cost / Apify | Pending |
| 22 | Daily run cap (e.g. 2 runs/day per user) | Medium | Low | Cost / Apify | Pending |
| 23 | Per-user Apify tokens (opt-in, bypasses shared quota) | High | Medium | Cost / Apify | Pending |
| 24 | Global shared fetch pool | Very High | High | Cost / Apify | Deferred (50+ users) |
