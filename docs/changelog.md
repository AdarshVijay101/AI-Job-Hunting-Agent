# Changelog: Final Backend MVP

This changelog summarizes the major architectural shifts made to reach the Final Backend MVP state.

## 1. Decoupling Scoring from the LLM
**The Issue**: Previously, the LLM was asked to generate the final ATS score and qualification bucket. This led to non-deterministic, black-box scores that fluctuated wildly and often aggressively disqualified candidates for minor infractions (like missing a preferred skill).
**The Fix**: All scoring logic was ripped out of the LLM prompt. The LLM now only outputs a structured JSON array of extracted requirements and evidence. A deterministic Python engine (`job_evaluation_contract.py`) calculates the numerical score and the final bucket.

## 2. ATS Proof Layer
**The Feature**: We added the `ats_requirement_matches` table and `v_ats_match_proof` view. Instead of throwing away the LLM's evidence, the Python engine explodes the validated JSON into individual rows, linking every single required skill directly to the job, the resume, and the evaluation. This provides the granular data necessary for the dashboard's "Proof Drawer."

## 3. OpenClaw Orchestrator Refactor
**The Issue**: The pipeline was executing via a brittle `subprocess.run` wrapper that shelled out to legacy scripts, making state management and error handling nearly impossible.
**The Fix**: `scripts/run_openclaw_cycle.py` now directly imports and executes Python modules. The orchestrator runs entirely in-memory, handling Fetch → Deduplicate → Insert → Prefilter → Evaluate → Save natively.

## 4. Configurable Decision Modes
**The Feature**: Added the `ATS_DECISION_MODE` environment variable (`strict`, `practical`, `aggressive`). 
* We defaulted to `practical` mode.
* This intercept true Hard Gates (like clearances and citizenship) and forces disqualifications, but elegantly forgives years-of-experience gaps or missing preferred skills by reducing the score instead of blindly disqualifying.

## 5. Recompute Utility
**The Feature**: Added `scripts/recompute_ats_decisions.py`. Because the LLM only extracts evidence, we can apply new Python scoring rules to historical jobs instantly. This utility parses the saved LLM JSON from the database and updates the scores and buckets without making new Anthropic API calls.

## 6. Accuracy Audit
**The Feature**: Added `scripts/evaluate_ats_accuracy.py` to compare the engine against `data/ats_gold_labels.csv`. This provides transparent metrics (Accuracy, Precision, Recall) and detailed mismatch evidence to help calibrate the engine.

## 7. Async Concurrent Evaluation

**The Issue**: The evaluation loop was fully sequential — each LLM call blocked the next. At ~20s per job, evaluating 20 jobs took ~7 minutes wall-clock time.

**The Fix**: The inner evaluation loop was replaced with `asyncio.gather` + `asyncio.Semaphore`. All jobs in a run now fire concurrently up to `max_concurrent_evaluations` (default 5, configurable in `config/openclaw.yaml`). An `asyncio.Lock` protects the shared stats dict. DB writes stay synchronous to avoid connection pool exhaustion.

**Async LLM client**: Added `call_llm_raw_async`, `_call_openai_async`, and `_call_anthropic_async` to `src/llm/llm_client.py` using `AsyncOpenAI` / `AsyncAnthropic`. The original sync `call_llm_raw` is untouched and still used by diagnostic scripts.

**Result**: 20-job runs that previously took ~7 minutes complete in ~2 minutes at concurrency=5.

---

## 8. Work Authorization Ground Truth

**The Issue**: The LLM was inferring visa/sponsorship status from contextual cues like university name or graduation year rather than from the candidate's actual authorization status. This caused inconsistent `sponsorship_conflict` flags across evaluations — the same candidate profile would be flagged as a conflict on one job and not another.

**The Fix**: Added a `work_authorization` JSONB column to `resume_versions` (`status`, `needs_sponsorship`, `notes`). The `assembleResumeText` function injects a `PROFILE METADATA` section into the resume text that the LLM receives, containing the exact authorization status. The system prompt was extended with explicit `WORK AUTHORIZATION RULES` that instruct the LLM to treat this metadata as ground truth and never infer visa status from other signals.

**Migration**: `sql_migrations/add_work_authorization.sql` — additive `ALTER TABLE`, no data loss.

---

## 9. Resume Manager — Work Authorization UI

**The Feature**: The Resume Manager page in the dashboard now includes a work authorization section: a status dropdown (OPT EAD, STEM OPT, H-1B, Green Card, US Citizen, TN, Other), a `Needs H-1B Sponsorship` checkbox, and a free-text notes field. The detail panel also displays these fields when viewing a resume.

**Files changed**: `dashboard/components/resumes/ResumeForm.tsx`, `dashboard/components/resumes/ResumeManager.tsx`, `dashboard/app/api/resumes/route.ts`, `dashboard/app/api/resumes/[id]/route.ts`, `dashboard/lib/utils/resume.ts`.

---

## 10. ATS Summary — Model Column

**The Issue**: All evaluations looked identical in the ATS Summary table — there was no way to know which LLM model had evaluated a given job, making it impossible to compare output quality across models.

**The Fix**: Added `model_name` to the `v_ats_evaluation_summary` view and surfaced it as a new column in the `AtsSummaryTable` component (rendered in monospace font, included in CSV export).

**Migration**: Requires `DROP VIEW IF EXISTS v_ats_evaluation_summary` before recreating it, since PostgreSQL does not allow adding a column in the middle of an existing view's select list.

---

## 11. Schema Fix — Optional LLM Self-Assessment Fields

**The Issue**: `llm_claimed_ats_score` and `llm_claimed_bucket` were declared as required non-nullable fields in `ComputedEvaluation`. Some models (e.g. DeepSeek) omitted these fields from their JSON response, causing the Pydantic validator to reject otherwise valid evaluations with a schema error.

**The Fix**: Both fields are now `Optional` in both `LLMEvaluationResponse` and `ComputedEvaluation`. They are debug-only fields — Python's computed score is the sole source of truth.

---

---

## 12. Structured Relocation Preference

**The Issue**: The LLM was treating onsite roles as location conflicts and setting `hard_disqualifier: true` even when the candidate was open to relocation, because relocation preference was expressed as free text ("Open to relocate throughout the US") with no structured parsing.

**The Fix**: Added a `relocation_preference` enum (`ANYWHERE_US`, `LIMITED`, `REMOTE_ONLY`, `NO`) and `relocation_notes` column to `resume_versions`. The `assembleResumeText` function injects a structured `Relocation Preference` field into the PROFILE METADATA block. The system prompt was updated with explicit relocation rules keyed off these enum values.

**Dashboard**: `ResumeForm` replaced the free-text relocation input with a dropdown and conditional "Allowed Locations" field for `LIMITED`. `ResumeManager` displays the readable label. All API routes now persist `current_location`, `relocation_preference`, and `relocation_notes`.

**Migration**: `sql_migrations/add_relocation_notes.sql` — additive `ALTER TABLE`.

---

## 13. Prompt Hard Gate Rules — YoE Threshold and Location

**The Issues**:
1. The LLM was classifying years-of-experience gaps as `HARD_GATE` in proof rows but setting `hard_disqualifier: false` in the main response — an internal inconsistency.
2. "Mandatory onsite" was listed as a hard gate trigger alongside clearance and citizenship, conflicting with the relocation rules section.

**The Fixes**:
- Added an explicit 2-year YoE gap threshold: gap ≤ 2 years → `REQUIRED` importance, score penalty only; gap > 2 years → `HARD_GATE` importance AND `hard_disqualifier: true`.
- Removed "mandatory onsite" from the hard gate list entirely. Location is governed solely by the RELOCATION RULES section and is **never** a `hard_disqualifier` by itself.

---

## 14. Priority Job Ordering — Pass-First, Newest-First

**The Issue**: When `max_jobs_per_run` is less than the total pending queue, the orchestrator was picking jobs in arbitrary order. `ambiguous` jobs (higher LLM uncertainty) were evaluated before `pass` jobs (high-confidence pre-filter matches), and older stale postings were processed ahead of fresh ones.

**The Fix**: `v_pending_jobs` now includes a `priority` column (`pass = 0`, `ambiguous = 1`). The orchestrator queries with `.order("priority", desc=False).order("date_added", desc=True)` — pass jobs first, newest within each tier.

**Migration**: `sql_migrations/update_pending_jobs_view_priority.sql`.

---

## 15. LLM Schema Resilience — Nested JSON and Boolean Coercion

**The Issue**: Some LLMs (especially when processing long/complex JDs) group fields under the prompt's section headers as nested JSON objects (e.g. `{"requirement_flags": {"hard_disqualifier": false}}` instead of flat `{"hard_disqualifier": false}`). Pydantic's `extra="forbid"` on `LLMEvaluationResponse` rejected these with cascading schema errors, failing the entire evaluation.

A second issue: the LLM occasionally sets `matched = "PARTIAL"` (a match_strength string) instead of a boolean in `requirement_matches` rows.

**The Fixes**:
- Added `flatten_llm_json()` in `openclaw_orchestrator.py` — runs before Pydantic validation, lifts fields from `requirement_flags`, `skill_analysis`, `self_assessment`, and `reasoning` objects to the top level, and drops non-schema keys like `profile_metadata`.
- Added `coerce_matched_boolean` model validator on `LLMRequirementMatch` — coerces match_strength strings in the `matched` field to booleans (`NONE → False`, all others → `True`), and backfills `match_strength` if missing.
- Added a flat JSON schema skeleton to the system prompt so models see the exact expected output structure upfront.

---

## 16. Dashboard Improvements — URL Filters, ISO Dates, Export Fixes

**URL-Persisted Filters**: All three table pages (`/jobs`, `/approved`, `/ats-summary`) now store active filters in the URL as query params. Cmd+R restores the exact filter state. Filters are bookmarkable and shareable.

**ISO Dates in CSV Export**: Export columns previously used `formatDate` (e.g. `"Jun 8, 2026"`), which Excel/Sheets converted to serial numbers (e.g. 46181). All date columns in CSV exports now use `formatDateIso` (`2026-06-08T19:36:56`).

**Link Column**: The `/jobs` page export was missing `listing_link`. All three export buttons now include a `Link` column.

---

---

## 17. Application Tracker & Retention Pruning

**The Feature:** Added a lightweight CRM layer on top of the evaluation pipeline via a new `application_stage` column on the `jobs` table.

**Stage values:** `saved` (default) → `applied` → `interviewing` → `offered` → `rejected` / `withdrawn` / `not_applied`. The `not_applied` value covers jobs the LLM qualified but the candidate decided to skip.

**Dashboard changes:**
- **Approved Jobs** — Inline editable stage `<select>` in each table row with optimistic update and revert-on-error. Stage filter in the toolbar (server-side, triggers re-render). Editable notes `<textarea>` in the slide panel (300 ms debounce, "Saved" flash confirmation).
- **All Jobs / ATS Summary** — Read-only stage badge column (colour-coded: `saved`→indigo, `applied`→blue, `interviewing`→amber, `offered`→green, `rejected`→red, `withdrawn`/`not_applied`→gray).
- **ProofDrawer** — Displays candidate notes read-only in the header section when present.
- **Cleanup page** — New "Terminal Applications" rule prunes jobs in `rejected | withdrawn | not_applied` stage older than N days (default 30). Follows the same counter + two-step confirm/delete UX as the existing four rules.

**API:** `PATCH /api/jobs/[id]` — thin write route accepting `{ application_stage?, notes? }` with allowlist validation and masked DB errors.

**Migrations:** `add_application_stage.sql` → `update_ranked_jobs_view.sql` → `update_ats_summary_view.sql` (both view updates require `DROP … CASCADE` due to column reordering).

---

## 18. Security Headers, HSTS & TLS Proxy

**The Feature:** Hardened the dashboard transport and response layer against common web vulnerabilities.

**next.config.ts headers (applied to every response):**
- `Strict-Transport-Security: max-age=31536000; includeSubDomains`
- `X-Frame-Options: DENY` — blocks clickjacking
- `X-Content-Type-Options: nosniff`
- `Referrer-Policy: strict-origin-when-cross-origin`
- `Permissions-Policy: camera=(), microphone=(), geolocation=()`
- `Content-Security-Policy` — `default-src 'self'`; `'unsafe-eval'` added to `script-src` in development only (webpack HMR requires it; production CSP is strict)

**nginx TLS proxy:** `docker-compose.yml` has an nginx service under `profiles: ["prod"]` so it only starts in production (`--profile prod`). It handles HTTP→HTTPS redirect and TLS termination, proxying plaintext to the Next.js container. `npm run dev` is unaffected.

**DB fix:** Added a partial unique index `job_evaluations_one_latest_per_job ON job_evaluations (job_id) WHERE is_latest = true` to enforce the is_latest invariant at the database level. Migration: `add_is_latest_unique_index.sql`.

---

## 19. Auth Middleware & Login Flow

**The Feature:** Locked the dashboard behind Supabase email/password authentication. All pages and API routes now require a valid session.

**Files added:**
- `dashboard/middleware.ts` — `@supabase/ssr` server client; calls `getUser()` (re-verifies with Supabase, not just the local cookie). Unauthenticated requests to pages → redirect to `/login`; unauthenticated API requests → `401 Unauthorized`. Sets `x-pathname` header on every response so the root layout can hide the Sidebar on `/login` and `/auth/*` without client-side navigation hooks.
- `dashboard/app/login/page.tsx` — Zod-validated email/password form. Uses `window.location.href` after success (full reload) so the fresh session cookie is picked up by middleware on the next request.
- `dashboard/app/api/auth/logout/route.ts` — POST route calling `supabase.auth.signOut()`.
- `dashboard/app/api/auth/callback/route.ts` — PKCE code exchange for invite and password-reset email links. `type=recovery` → `/auth/reset-password`; others → `/approved`.
- `dashboard/app/auth/reset-password/page.tsx` — Password update form (min 8 chars, confirm-match Zod validation).
- `dashboard/lib/supabase/client.ts` — browser-side `createBrowserClient` wrapper.
- Sidebar logout button calls `/api/auth/logout` then redirects to `/login`.

**Key decision:** `NEXT_PUBLIC_SUPABASE_ANON_KEY` is intentionally public — it's designed to be. The security boundary for data access is RLS (Phase 2.2 Week 2), not key secrecy.

---

## Final Test Status
* **Python Unit Tests**: 75 passing (`pytest tests/unit/ -v`).
* **Dashboard Tests**: 212 passing (`cd dashboard && npx vitest run`).
* **Accuracy Metrics**: 80% accuracy, 100% precision, 100% recall on the 5-label smoke test.
* **Migration Compatibility**: All SQL schemas were applied additively, ensuring backward compatibility with legacy views.
