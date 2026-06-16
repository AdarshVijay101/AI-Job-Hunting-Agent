# Job Harvest Agent — Technical Reference

**Audience:** Engineers, technical reviewers, product developers
**Version:** 1.0 · June 2026

---

## 1. Python Pipeline

### 1.1 Entry Points

| Script | Purpose |
|---|---|
| `scripts/run_openclaw_cycle.py` | Primary entry point. Loads config, calls `run_full_cycle()`, catches uncaught exceptions and sends Telegram failure notification. |
| `scripts/run_pipeline.py` | Team 1 script. Runs only fetch → dedup → insert → prefilter. Does not evaluate. |
| `scripts/openclaw_entrypoint.py` | Scheduler-friendly wrapper with stdout progress reporting. Cron-safe. |
| `scripts/recompute_ats_decisions.py` | Re-scores existing evaluations without calling the LLM. Reads stored `raw_response` JSON and re-runs the Python scoring engine. |
| `scripts/evaluate_ats_accuracy.py` | Runs precision/recall audit against `data/ats_gold_labels.csv`. |
| `scripts/check_llm_provider.py` | Validates LLM config. `--dry-run-config` validates without spending tokens; `--live-test` sends one real call. |

### 1.2 Source Modules

```
src/
├── db.py                          Supabase client singleton — reads SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY from env
├── contracts/
│   └── job_evaluation_contract.py Source of truth for scoring. Contains:
│                                   - LLMRequirementMatch (Pydantic, per-requirement schema)
│                                   - LLMEvaluationResponse (Pydantic, full LLM output schema)
│                                   - ComputedEvaluation (Python-computed final result)
│                                   - compute_ats_score() — deterministic formula
│                                   - decide_final_bucket() — QUALIFIED / AMBIGUOUS / DISQUALIFIED
│                                   - build_computed_evaluation() — orchestrates score + bucket + proof rows
├── fetch/
│   └── apify_client.py            Calls Apify REST API. Reads APIFY_TOKEN from env.
│                                   Normalises raw actor output to a flat job dict.
│                                   451 lines.
├── llm/
│   └── llm_client.py              Provider-agnostic async LLM caller.
│                                   Dispatches to Anthropic / OpenAI / DeepSeek / Qwen / Ollama based on LLM_PROVIDER env var.
│                                   Always async (call_llm_raw_async).
├── orchestration/
│   └── openclaw_orchestrator.py   Central conductor. 794 lines.
│                                   Stage functions: run_fetch_stage, run_dedup_stage, run_insert_stage,
│                                   run_prefilter_stage, run_evaluation_stage, run_verification_stage,
│                                   run_notification_stage, _notify_telegram
│                                   Top-level entry: run_full_cycle()
└── pipeline/
    ├── deduplicator.py            listing_link dedup + seen_count upsert via RPC
    ├── html_stripper.py           Regex HTML → plain text
    ├── inserter.py                Bulk insert into jobs table
    ├── location_fallback.py       Apify location field + regex fallback
    └── pre_filter.py              FR-10/11/12 phrase matching. 120 lines.
```

### 1.3 Evaluation Pipeline — Step by Step

```
run_full_cycle(config)
│
├── [1] run_fetch_stage()
│       Calls Apify API → returns raw job list
│       On failure: sends Telegram ❌, returns early
│
├── [2] run_dedup_stage()
│       Strips duplicate listing_link values
│       Calls increment_seen_batch() RPC to update seen_count on existing rows
│       On failure: sends Telegram ❌, returns early
│
├── [3] run_insert_stage()
│       Bulk inserts new jobs to `jobs` table
│       Sets agent_status = 'pending'
│       On failure: sends Telegram ❌, returns early
│
├── [4] run_prefilter_stage()
│       Reads phrase_lists.yaml + profile.yaml
│       FR-10: sponsorship phrases (if sponsorship_needed = true)
│       FR-11: ITAR phrases (if itar_eligible = false)
│       FR-12: clearance phrases (if clearance_current = false)
│       Discarded jobs → agent_status = 'skipped', final_bucket = 'DISQUALIFIED'
│
├── [5] run_evaluation_stage()
│       Reads v_openclaw_pending_jobs (agent_status = 'pending', jd IS NOT NULL)
│       Fires up to max_concurrent_evaluations LLM calls via asyncio.gather + Semaphore
│       Per job:
│         1. build_system_prompt(resume_text) — resume injected once per batch
│         2. build_user_prompt(job) — JD injected per job
│         3. call_llm_raw_async() — async LLM call
│         4. extract_json_object() — strips markdown fences
│         5. flatten_llm_json() — normalises nested/quirky LLM output
│         6. LLMEvaluationResponse.model_validate() — Pydantic schema check
│         7. build_computed_evaluation() — Python computes score + bucket + proof rows
│         8. save_valid_evaluation() or save_failed_evaluation()
│       Writes: job_evaluations, ats_requirement_matches, updates jobs denorm columns
│       Inserts run record to openclaw_agent_runs
│
├── [6] run_verification_stage()
│       Spot-checks that proof rows were written for valid evaluations
│
├── [7] Export CSV
│       Queries v_openclaw_ranked_jobs filtered to current run's job IDs
│       Writes CSV to config.exports.output_dir
│
└── [8] _notify_telegram()
        Sends ✅ summary + CSV file to Telegram chat_id via openclaw CLI
```

### 1.4 LLM JSON Normalisation (`flatten_llm_json`)

The LLM output normaliser handles real-world model quirks before Pydantic validation:

- Unwraps nested sections (e.g. `{ "evaluation": { "requirements": [...] } }` → flat dict)
- Coerces `matched` field: string `"true"/"false"` → Python bool
- Strips null byte characters that some models insert
- Pulls `requirements` list from nested keys if top-level key is absent

This is why evaluations rarely fail on well-known providers even when the model doesn't follow the schema exactly. The Pydantic layer is the hard boundary.

### 1.5 Scoring Engine (`job_evaluation_contract.py`)

The scoring formula is deterministic Python — the LLM never assigns a number.

```
ATS Score = (tech_stack_score × 0.45) + (seniority_score × 0.30)
           + (domain_score × 0.15) + (clearance_score × 0.10)
```

**Dimension score derivation:**
Each dimension score (0–100) is the weighted average of `score_awarded / max_score` across all proof rows in that dimension. `score_awarded` is determined per row by `match_strength` (EXACT=1.0, STRONG=0.85, PARTIAL=0.5, WEAK=0.2, NONE=0.0) × `max_score`.

**Neutral fallback:** If a job has zero proof rows for domain or clearance, those dimensions default to 70 (not penalised for requirements that don't exist in the JD).

**Decision modes** (`ATS_DECISION_MODE` env var):
- `practical` (default) — forgives minor YoE gaps and missing preferred skills
- `strict` — any required skill gap or YoE gap → DISQUALIFIED
- `aggressive` — lower thresholds, favours candidate

**True hard gates** (override score in all modes):
- Active security clearance required + candidate doesn't hold one
- ITAR / Export Control citizenship requirement
- Work authorization conflict
- Mandatory degree or license the candidate doesn't hold

Location/onsite requirements are never a hard gate. They incur a score penalty only.

---

## 2. Database

### 2.1 Supabase Project

| Property | Value |
|---|---|
| Provider | Supabase (managed PostgreSQL) |
| Plan | Free tier |
| Default row cap per query | 1,000 rows (PostgREST hard limit on free plan) |
| RLS | Configured but bypassed by service role key on all current clients |
| Data at rest | Encrypted (Supabase default) |
| Data residency | Supabase project region (set at project creation) |

### 2.2 Tables

#### `jobs` — core state machine

Every job posting ever seen. Central state machine for the pipeline.

| Column | Type | Notes |
|---|---|---|
| `id` | uuid PK | |
| `listing_link` | text UNIQUE | Dedup key |
| `company_name` | text | |
| `job_title` | text | |
| `location` | text | Normalised by `location_fallback.py` |
| `jd` | text | HTML-stripped plain text |
| `posted_at` | text | Raw string from Apify — inconsistent formats |
| `source` | text | Apify actor / job board |
| `prefilter_decision` | text | `not_run` → `pass | ambiguous | discard | error` |
| `prefilter_reasons` | jsonb | Array of `{reason_code, reason_text}` |
| `agent_status` | text | `not_ready → pending → in_progress | skipped → evaluated | error` |
| `final_bucket` | text | `QUALIFIED | AMBIGUOUS | DISQUALIFIED` |
| `disqualifier_flags` | jsonb | Array of `{reason_code, reason_text}` |
| `latest_ats_score` | float | Denormalised from `job_evaluations.is_latest = true` |
| `latest_evaluated_at` | timestamptz | Denormalised |
| `is_bookmarked` | bool | Dashboard write |
| `notes` | text | Dashboard write |
| `date_added` | timestamptz | Insert timestamp |
| `seen_count` | int | Incremented on each Apify run that returns this URL |

#### `job_evaluations` — one row per evaluation per job

| Column | Type | Notes |
|---|---|---|
| `id` | uuid PK | Also used as `evaluation_id` in proof rows |
| `job_id` | uuid FK → jobs | |
| `agent_run_id` | uuid FK → openclaw_agent_runs | Links evaluation to its run |
| `resume_id` | uuid FK → resume_versions | Resume used for this evaluation |
| `is_latest` | bool | True for the most recent evaluation of a job |
| `ats_score` | float | Python-computed |
| `decision` | text | `QUALIFIED | AMBIGUOUS | DISQUALIFIED` |
| `confidence` | text | LLM-reported |
| `tech_stack_score` | float | |
| `seniority_score` | float | |
| `domain_score` | float | |
| `clearance_score` | float | |
| `overall_fit_score` | float | |
| `hard_gate_found` | bool | |
| `reasoning_summary` | text | LLM-generated |
| `recommendation` | text | LLM-generated |
| `top_strengths` | jsonb | |
| `top_gaps` | jsonb | |
| `matched_required_skills` | jsonb | |
| `missing_required_skills` | jsonb | |
| `risk_flags` | jsonb | |
| `raw_response` | text | Original LLM JSON — used by recompute script |
| `evaluated_at` | timestamptz | |

#### `ats_requirement_matches` — proof layer

One row per requirement per evaluation. Powers the Proof Drawer.

| Column | Type | Notes |
|---|---|---|
| `evaluation_id` | uuid FK → job_evaluations | |
| `job_id` | uuid | Denormalised for query convenience |
| `resume_id` | uuid | |
| `requirement_type` | text | `tech_stack | seniority | domain | clearance` |
| `requirement_importance` | text | `HARD_GATE | REQUIRED | PREFERRED | RESPONSIBILITY` |
| `requirement_text` | text | Extracted from JD |
| `matched` | bool | |
| `match_strength` | text | `EXACT | STRONG | PARTIAL | WEAK | NONE` |
| `score_awarded` | float | |
| `max_score` | float | |
| `jd_evidence_quote` | text | Direct quote from JD |
| `resume_evidence_quote` | text | Direct quote from resume |
| `explanation` | text | LLM explanation of the match decision |
| `uncertainty_reason` | text | Null unless LLM flagged uncertainty |

#### `resume_versions`

| Column | Type | Notes |
|---|---|---|
| `id` | uuid PK | |
| `is_active` | bool | Only one active at a time; the pipeline always uses the active resume |
| `resume_name` | text | User-assigned label |
| `resume_text` | text | Assembled plain text sent to LLM |
| `first_name`, `last_name`, `email`, `phone` | text | PII fields |
| `linkedin_url`, `github_url` | text | |
| `target_role`, `experience` | text | |
| `current_location` | text | |
| `relocation_preference` | text | |
| `work_authorization` | jsonb | `{status, needs_sponsorship, notes}` |

#### `openclaw_agent_runs`

One row per pipeline execution batch.

| Column | Type | Notes |
|---|---|---|
| `id` | uuid PK | Foreign key in `job_evaluations.agent_run_id` |
| `run_type` | text | `scheduled | manual | reprocess` |
| `model_name` | text | |
| `resume_id` | uuid | Resume used |
| `status` | text | `started | completed | failed` |
| `input_count` | int | Pending jobs at start |
| `evaluated_count` | int | |
| `qualified_count` | int | |
| `ambiguous_count` | int | |
| `disqualified_count` | int | |
| `error_count` | int | |
| `error_message` | text | Set on failure |
| `started_at` | timestamptz | |
| `completed_at` | timestamptz | |

### 2.3 Views

| View | Purpose | Used By |
|---|---|---|
| `v_openclaw_pending_jobs` | `agent_status = 'pending'`, `jd IS NOT NULL`, sorted pass-first then newest | Orchestrator evaluation stage |
| `v_openclaw_ranked_jobs` | All evaluated jobs (`is_latest = true`), joined with resume name | Approved Jobs page, All Jobs page, CSV export |
| `v_ats_evaluation_summary` | Per-evaluation proof row counts (matched, missing, hard gate stats) | ATS Summary page |
| `v_ats_match_proof` | All proof rows with evidence quotes and scores | Proof Drawer |

### 2.4 Migration Order

```
schema_preprocessing.sql                → jobs, resume_versions, v_openclaw_pending_jobs
schema_dedup_helpers.sql                → increment_seen_batch() RPC function
schema_openclaw_processing.sql          → job_evaluations, openclaw_agent_runs, v_openclaw_ranked_jobs
add_ats_requirement_matches.sql         → ats_requirement_matches table + indexes
add_ats_match_proof_view.sql            → v_ats_match_proof
add_ats_dashboard_summary_view.sql      → v_ats_evaluation_summary
add_work_authorization.sql              → work_authorization JSONB on resume_versions
add_relocation_notes.sql                → relocation_preference, relocation_notes on resume_versions
update_pending_jobs_view_priority.sql   → adds priority column to v_openclaw_pending_jobs
```

---

## 3. Dashboard

### 3.1 Architecture

**Framework:** Next.js 15 (App Router), TypeScript, Tailwind CSS v4
**Deployment:** Docker (`output: 'standalone'` in `next.config.ts`)
**Database access:** All Supabase calls run in Next.js Server Components or API Route Handlers — never from the browser.

```
Browser (client JS)
    │
    │  fetch("/api/...")            ← relative URL calls, no credentials in browser
    ▼
Next.js Server (API Routes / Server Components)
    │
    │  SUPABASE_SERVICE_ROLE_KEY    ← server-side env var, never sent to browser
    ▼
Supabase
```

### 3.2 Pages and Data Sources

| Route | Type | Data Source | Writes? |
|---|---|---|---|
| `/approved` | Server Component | `v_openclaw_ranked_jobs` + `jobs.jd` | No (table renders client-side) |
| `/jobs` | Server Component | `v_openclaw_ranked_jobs` | No |
| `/ats-summary` | Server Component | `v_ats_evaluation_summary` | No |
| `/resumes` | Server Component | `resume_versions` | Yes — create, update, delete, activate via API routes |
| `/analytics` | Server Component | `v_openclaw_ranked_jobs`, `openclaw_agent_runs` | No |
| `/runs` | Server Component | `openclaw_agent_runs` + `job_evaluations` | No |
| `/cleanup` | Server Component | None (static shell) | Yes — delete via `/api/cleanup` |

### 3.3 API Routes

All routes are Next.js Route Handlers (server-side). All use `getSupabaseClient()` from `lib/supabase/server.ts`.

| Route | Method | What It Does | Input Validation |
|---|---|---|---|
| `GET /api/proof/[evaluationId]` | GET | Returns all proof rows for an evaluation from `v_ats_match_proof` | None beyond path param |
| `GET /api/cleanup/preview` | GET | Returns row counts for all 4 cleanup rules given retention days | Days parsed as Number, defaults applied |
| `DELETE /api/cleanup` | DELETE | Deletes matching rows from `jobs` table per rule + cutoff date | Rule validated against allowlist; days must be ≥ 1 |
| `POST /api/resumes` | POST | Creates a new resume version in `resume_versions` | No explicit required-field check; Supabase enforces NOT NULL |
| `PATCH /api/resumes/[id]` | PATCH | Updates an existing resume version | No ownership check (single-user) |
| `DELETE /api/resumes/[id]` | DELETE | Deletes a resume version | Rejects if `is_active = true` |
| `POST /api/resumes/[id]/activate` | POST | Sets `is_active = true`, deactivates all others | No |

### 3.4 Client Components

Client components (`'use client'`) handle interactivity only. None make direct Supabase calls. All outbound requests go to internal `/api/...` routes.

| Component | What It Does Client-Side |
|---|---|
| `ApprovedTable` | Filtering, sorting, pagination (all in-memory), slide panel, export to CSV |
| `JobsTable` | Same pattern |
| `AtsSummaryTable` | Filtering, sorting, row click to open ProofDrawer |
| `ProofDrawer` | `fetch("/api/proof/{evaluationId}")` on open, in-drawer filtering |
| `CleanupPage` | `fetch("/api/cleanup/preview")` on load + interval change; `fetch("/api/cleanup", DELETE)` on confirm |
| `ResumeManager` | `fetch("/api/resumes/{id}", DELETE)` and `fetch("/api/resumes/{id}/activate", POST)` |
| `ResumeForm` | `fetch("/api/resumes", POST)` or `fetch("/api/resumes/{id}", PATCH)` |
| `ThemeToggle` | `localStorage` read/write for dark/light preference |
| `AnalyticsSections` | Chart rendering from server-fetched data |

---

## 4. Known Limitations

### 4.1 Supabase 1,000-Row Query Cap

**What:** Supabase PostgREST enforces a hard limit of 1,000 rows per query response on the free plan. This cannot be raised without upgrading to a paid plan.

**Where it applies:** Every `.select()` call in the dashboard — Approved Jobs, All Jobs, ATS Summary, Runs, Analytics.

**Current state:** The dashboard fetches all rows into memory at page load and paginates client-side. Once any table exceeds 1,000 rows, the dashboard silently returns a truncated result set. The user sees fewer rows than actually exist, with no warning.

**How fast this is hit:** At current Apify config (800+ jobs/day), the `jobs` table grows by hundreds of rows per run. The approved jobs table (QUALIFIED + AMBIGUOUS) was at 847 rows within one week. The `jobs` table itself will be in the tens of thousands within weeks.

**The fix (not yet implemented):** Server-side pagination — pass `page` + `pageSize` from URL search params into `.range(offset, offset + pageSize - 1)` on each server component query. Never fetches more than one page at a time. See `docs/improvements.md` #13.

### 4.2 `posted_at` Stored as Raw Text

Apify returns posting dates in inconsistent formats (`"2 days ago"`, `"June 3"`, `"2026-05-28"`). The pipeline stores these raw. The dashboard sorts by `date_added` (fetch time) as a proxy for posting date. Truly fresh postings that Apify surfaces late are not reliably ordered. See `docs/improvements.md` #8.

### 4.3 No Dashboard Authentication

There is no login, session, or auth layer on the dashboard. Anyone who can reach the URL has full access including the Cleanup delete operations. Acceptable for a localhost deployment; a blocker for any internet-facing deployment.

### 4.4 Scoring Calibrated for Technical Roles Only

The Tech Stack dimension carries 45% weight with no neutralisation rule. Non-technical roles (Business Analyst, Product Manager, Consultant, Program Manager) are systematically under-scored and will land AMBIGUOUS or DISQUALIFIED even when the candidate is qualified. See `src/contracts/job_evaluation_contract.py` and `FINDINGS.md`.

### 4.5 Small Gold Label Dataset

The accuracy baseline (80% exact, 100% precision, 100% recall) is computed against 5 hand-labelled jobs. This is a smoke test. Statistical significance requires 20–50 labels minimum. See `data/ats_gold_labels.csv`.

### 4.6 LLM Schema Failure Rate

Expect a ~1–2% evaluation failure rate from malformed JSON even with production-grade models. The pipeline marks these jobs as `agent_status = 'error'` and they are retried on the next cycle. The cleanup page can prune persistent error jobs after N days.

### 4.7 Single-User Architecture

One active resume, one Supabase project, one Apify account. The data model has no user/tenant concept. Multi-user deployment requires a redesign of the data model (per-user namespacing or tenant isolation), RLS policies, and a dashboard authentication layer.

---

## 5. Security Scan — Dashboard Network Exposure

### 5.1 Environment Variables in Client JavaScript

**Finding: No credentials are exposed to the browser.**

Next.js only bundles environment variables prefixed with `NEXT_PUBLIC_` into client-side JavaScript. A search of the entire dashboard codebase (excluding `node_modules`) finds **zero** `NEXT_PUBLIC_` variable references.

`SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` are used without the `NEXT_PUBLIC_` prefix exclusively in `lib/supabase/server.ts`, which is a server-only module. Next.js ensures server modules never run in the browser bundle.

`next.config.ts` contains no `env:` block that would inject variables into the client bundle.

**Verdict: ✅ No credentials in client-side JavaScript.**

### 5.2 Network Calls from the Browser

All browser-initiated requests go to internal Next.js API routes using relative URLs (e.g. `fetch("/api/proof/123")`). There are no direct Supabase calls, no calls to external APIs, and no hardcoded URLs in client components.

| What the browser calls | Where it goes | Credentials involved |
|---|---|---|
| `GET /api/proof/{evaluationId}` | Next.js API route → Supabase (server) | None in request |
| `GET /api/cleanup/preview?...` | Next.js API route → Supabase (server) | None in request |
| `DELETE /api/cleanup` (JSON body) | Next.js API route → Supabase (server) | None in request |
| `POST /api/resumes` (JSON body) | Next.js API route → Supabase (server) | None in request |
| `PATCH /api/resumes/{id}` | Next.js API route → Supabase (server) | None in request |
| `DELETE /api/resumes/{id}` | Next.js API route → Supabase (server) | None in request |
| `POST /api/resumes/{id}/activate` | Next.js API route → Supabase (server) | None in request |

**Verdict: ✅ No credentials in any browser-initiated network call.**

### 5.3 API Route Input Validation

| Route | Validation Present | Gap |
|---|---|---|
| `DELETE /api/cleanup` | ✅ Rule validated against allowlist; days ≥ 1 check | No auth check — any caller can delete records |
| `GET /api/cleanup/preview` | ✅ Days parsed with Number(), defaults applied | No auth check |
| `GET /api/proof/[evaluationId]` | ✅ Path param only | No ownership check; any evaluationId accepted |
| `POST /api/resumes` | ⚠️ Partial — relies on Supabase NOT NULL for required fields | No explicit required-field validation; Supabase error message proxied to client |
| `PATCH /api/resumes/[id]` | ⚠️ No ownership check | Single-user acceptable; multi-user requires ownership enforcement |
| `DELETE /api/resumes/[id]` | ✅ Rejects active resume deletion | |
| `POST /api/resumes/[id]/activate` | None beyond path param | |

### 5.4 Supabase Error Message Leakage

All API routes proxy Supabase error messages directly to the HTTP response body (e.g. `return NextResponse.json({ error: error.message }, { status: 500 })`). In most cases these are generic messages, but Postgres errors can expose table names, column names, or constraint names that reveal database schema details.

**Risk level:** Low for a private deployment. Medium for a public-facing product — schema information in error responses aids an attacker mapping the data model.

**Fix (not implemented):** Sanitise error responses at the API route level — log the full error server-side, return a generic `"An error occurred"` to the client.

### 5.5 Resume PII Transmission

When a user creates or updates a resume via the dashboard, the form data (name, email, phone, LinkedIn URL, full resume text) is sent from the browser to `/api/resumes` as a JSON POST body. This data then goes from the Next.js server to Supabase.

**If the dashboard is served over HTTPS (recommended):** This transmission is encrypted end-to-end.
**If served over plain HTTP:** Full PII is transmitted in cleartext.

The Docker 
deployment does not configure TLS — it serves on a plain HTTP port. TLS termination is expected to be handled by a reverse proxy (nginx, Caddy, Cloudflare Tunnel) in front of the container.

**Verdict: ⚠️ TLS is required but not enforced by the application itself. Deploy behind a TLS-terminating proxy.**

### 5.6 Summary

| Check | Status | Notes |
|---|---|---|
| Credentials in client JS | ✅ Clean | No NEXT_PUBLIC_ vars, no hardcoded keys |
| Credentials in browser network calls | ✅ Clean | All calls go to internal API routes |
| Direct Supabase calls from browser | ✅ None | Server-only Supabase client |
| API route input validation | ⚠️ Partial | Cleanup validates; resume routes rely on Supabase enforcement |
| API route authentication | 🔴 None | No auth on any route |
| Supabase error message exposure | ⚠️ Low risk | Schema detail leakage possible |
| PII transmission encryption | ⚠️ Depends on deployment | App does not enforce HTTPS; requires TLS proxy |
| Service role key scope | 🔴 Admin-level | Both backend and dashboard use the same unrestricted key |
