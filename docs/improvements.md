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

The following items are blockers for productizing the system — deploying it for more than one user or making it publicly accessible. Each one is acceptable for a single-user private deployment but becomes a hard requirement the moment a second person needs access or the app faces an internet-facing URL.

---

### 15. Authentication & Access Control

**What:** The dashboard currently has no authentication layer — any user who can reach the URL has full read access to the complete job evaluation dataset, can trigger cleanup deletions, and can access every API route. The `SUPABASE_SERVICE_ROLE_KEY` is server-side only (never in client JS), but there is no mechanism to distinguish who is making requests.

This is acceptable for a single-user personal deployment on a private network, but is a hard blocker for any multi-user or hosted product deployment.

**What needs to be added:**
- An auth provider integrated into Next.js middleware (Clerk, Auth0, Supabase Auth, or NextAuth are all viable)
- Middleware protection: unauthenticated requests to any `app/` route redirect to a login page
- All `/api/*` routes must validate a session token before executing any query
- The cleanup `/api/cleanup` DELETE route especially needs protection — currently a single unauthenticated `DELETE` request can destroy all disqualified jobs

**Scope of change:** Medium-High. Requires adding a session middleware, protecting every API route, and adding a login UI. No schema changes needed for single-user mode.

**Impact:** Critical — without this, the dashboard cannot be deployed to any shared or cloud environment safely.

**Effort:** Medium — straightforward to add with Clerk or Supabase Auth + Next.js middleware, but touches every API route file.

---

### 16. API Error Response Sanitization

**What:** All `/api/*` routes currently proxy raw Supabase error messages directly into the HTTP response body. Supabase/PostgREST error payloads include table names, column names, constraint names, and sometimes query fragments (e.g. `'duplicate key value violates unique constraint "jobs_listing_link_key"'`). This gives an unauthenticated caller a free schema map.

**Current state:** In `app/api/cleanup/route.ts`, if a `DELETE` call fails, the error is returned as:
```json
{ "error": "<raw Supabase error message>" }
```

**Fix:** Catch the Supabase error in each API route, log it server-side (for debugging), and return only a generic message to the caller:
```json
{ "error": "Database error. Check server logs." }
```

**Impact:** Medium — eliminates information leakage that aids schema enumeration. No functional change for legitimate callers.

**Effort:** Low — a one-line change per API route file (there are currently ~7 routes). Add a shared `handleDbError()` utility in `lib/utils/` to keep it consistent.

---

### 17. HTTPS / TLS Enforcement

**What:** Next.js serves HTTP — it does not terminate TLS. The app has no mechanism to force HTTPS redirects or set `Strict-Transport-Security` headers. For any deployment beyond localhost, TLS must be provided by a reverse proxy layer (nginx, Caddy, Traefik, or a cloud load balancer).

**Why it matters for a product:**
- Once authentication is added (#15), session tokens and auth cookies travel in plaintext over HTTP without TLS
- The Supabase service role key is never sent to the browser, but API route responses (evaluation data, job descriptions) travel unencrypted
- Without `Strict-Transport-Security`, a browser will still try HTTP even if the proxy forces HTTPS

**What to do:**
1. Add `next.config.js` headers: `Strict-Transport-Security: max-age=31536000; includeSubDomains`
2. Document that the deployment must sit behind a TLS-terminating reverse proxy
3. For cloud deployments: Vercel, Railway, Render, Fly.io all provide TLS automatically — this is only a gap for self-hosted deployments

**Impact:** Critical for any deployment outside of localhost.

**Effort:** Low — header config is a one-liner in `next.config.js`. Reverse proxy setup is an infrastructure/deployment concern, not a code change.

---

### 18. Multi-Resume / Multi-Profile Support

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

---

### 19. Job Search Configuration UI

**What:** Search terms (`titleSearch`), excluded titles (`titleExclusionSearch`), and target locations (`locationSearch`) are currently configurable only through the OpenClaw agent's `~apify-titles`, `~apify-exclude-titles`, and `~apify-locations` commands — which require the user to understand the agent interface. For a product, these should be configurable in the dashboard itself.

**What this involves:**
- A new **Settings** page in the dashboard sidebar
- Three editable list inputs (add/remove items) for title search terms, excluded titles, and locations
- An API route (`/api/settings/search`) that writes changes to `config/agent.yaml`

**Security note:** Writing to the filesystem from a web API route is safe for a single-user local deployment, but in a hosted product this config must move to the database (per-user config row) rather than a flat file.

**Related config not in the dashboard:**
- `fit_threshold` (minimum ATS score to consider qualified) — currently in `config/openclaw.yaml`, only changeable via agent
- `max_jobs_per_run` — same

**Impact:** Medium — significantly improves usability for non-technical users who don't have access to the OpenClaw agent interface.

**Effort:** Medium — new page + API route + file write logic. Reads are simple (parse YAML); writes require regex-safe YAML manipulation.

---

### 14. Application Tracker

**What:** Add an `application_stage` column to the `jobs` table that lets the user tag each QUALIFIED or AMBIGUOUS job with where it is in their job search process. Displayed as a dropdown in the Approved Jobs table and slide panel.

**Why it's needed:** QUALIFIED and AMBIGUOUS jobs currently have no cleanup path — the cleanup page explicitly excludes them. At 847 approved jobs in one week (~120/day), the Approved Jobs table grows indefinitely with no way to prune acted-on jobs. The Application Tracker unlocks a new cleanup rule: delete QUALIFIED/AMBIGUOUS jobs where the stage is terminal (rejected, withdrawn) and older than N days.

**Stages:**
```
saved → applied → phone_screen → interviewing → offer_received
                                              → rejected
                                              → withdrawn
```
`saved` is the default for any newly approved job (replaces the current implicit "do nothing" state). Terminal stages (`rejected`, `withdrawn`) are safe to archive via the cleanup page.

**What it unlocks:**
- Cleanup page gets a new rule: *QUALIFIED/AMBIGUOUS jobs where `application_stage IN ('rejected', 'withdrawn')` older than N days* — first time the Approved Jobs table has a pruning mechanism
- Visibility into your actual funnel: how many saved → applied → interviews → offers
- Natural home for the existing `is_bookmarked` flag (bookmarked = saved, effectively)

**Schema change:** One new `application_stage` column on `jobs` with a `CHECK` constraint on the allowed values. Default: `'saved'`. The `is_bookmarked` column stays — it means something slightly different (pinned/starred, not stage).

**Dashboard changes:**
- Approved Jobs table: inline stage dropdown on each row (or in the slide panel)
- Cleanup page: new rule card for terminal-stage approved jobs
- Analytics page: funnel chart of stage distribution

**Impact:** High — permanently solves approved job accumulation; also gives real visibility into the job search funnel.

**Effort:** Medium — migration + API route to update stage + dropdown in ApprovedTable + new cleanup rule.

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
| 14 | Application Tracker (stage tagging for approved jobs) | High | Medium | Dashboard | Pending |
| 15 | Authentication & Access Control | Critical | Medium | Product | Pending |
| 16 | API error response sanitization | Medium | Low | Product / Security | Pending |
| 17 | HTTPS / TLS enforcement | Critical | Low (infra) | Product / Security | Pending |
| 18 | Multi-resume / multi-profile support | High | High | Product | Pending |
| 19 | Job search configuration UI | Medium | Medium | Product / UX | Pending |
