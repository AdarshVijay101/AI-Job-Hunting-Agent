# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Language & Runtime

All implementation is **Python 3**. Use a virtual environment:

```bash
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
```

Run any script from the repo root with the venv active. The `.env` file is loaded via `python-dotenv` at the top of every entry-point script.

## Project Status

**Pipeline is fully operational end-to-end:**

- **Collection pipeline:** fetch → dedup → preprocess → pre-filter. `v_pending_jobs` is live.
- **ATS evaluation engine:** deterministic Python scoring, granular proof layer, and pluggable LLM provider. Three Supabase views serve the dashboard.
- **Dashboard:** Next.js frontend in `dashboard/`. Auth-gated (Supabase email/password via `@supabase/ssr` middleware). Reads job data from Supabase views; writes only `jobs.application_stage`, `jobs.notes`, `jobs.is_bookmarked`. Dockerized for deployment with nginx TLS proxy.

## What This Is

Job Harvest Agent (JHA) — an automated pipeline that fetches job postings via Apify, applies deterministic script-based pre-filtering, then uses an LLM to score and rank remaining postings against a user's profile. The LLM is an **evidence extractor only** — Python deterministically computes all scores and decisions.

## Running the Pipeline

```bash
# Fetch → dedup → insert → prefilter new jobs
python scripts/run_pipeline.py

# Reprocess all jobs through pre-filter (e.g. after updating phrase_lists.yaml)
python scripts/run_pipeline.py --reprocess

# Full evaluation cycle (fetch → evaluate → export CSV)
python scripts/run_cycle.py

# Evaluation only (skip fetch/dedup/insert/prefilter)
python scripts/run_cycle.py --skip-fetch

# With LLM override
python scripts/run_cycle.py --llm-provider openai --llm-model gpt-4o
```

## Testing

**TDD is the default.** Write tests before implementing any new module. Red → green → refactor.

```bash
# Unit tests — no external deps, always fast
pytest tests/unit/ -v

# Integration tests — require .env with Supabase + Apify credentials
pytest tests/ -m integration -v

# All non-integration tests
pytest tests/ -m "not integration" -v

# Dashboard tests (Vitest)
cd dashboard && npx vitest run
```

## Architecture

```
[Scheduler] → [Apify fetch] → [Deduplicator] → [Preprocessor] → [Pre-filter scripts]
                                                                          ↓
                                                               [Supabase: jobs table]
                                                                          ↓
                                              [Pipeline reads v_pending_jobs]
                                                                          ↓
                                        [LLM extracts evidence JSON (Pydantic-validated)]
                                                                          ↓
                                   [Python engine scores + buckets + generates proof rows]
                                                                          ↓
                              [job_evaluations + ats_requirement_matches + pipeline_runs]
                                                                          ↓
                                                    [Dashboard reads 3 Supabase views]
```

**Team 1 owns:** `jobs`, `resume_versions`, `v_pending_jobs`
**Team 2 owns:** `job_evaluations`, `ats_requirement_matches`, `pipeline_runs`, `v_ranked_jobs`, `v_ats_match_proof`, `v_ats_evaluation_summary`
**Dashboard:** read-only; only writes `jobs.is_bookmarked`, `jobs.notes`, and `jobs.application_stage`

## Repository Structure

```
job-hunt-agent/
├── src/
│   ├── db.py                            # shared Supabase client
│   ├── contracts/
│   │   └── job_evaluation_contract.py   # Pydantic LLM schema + Python scoring engine (source of truth)
│   ├── config_loader.py                 # reads apify/pipeline/profile config from pipeline_config DB table
│   ├── fetch/
│   │   └── apify_client.py              # Apify REST fetch + field normalization; token never appears in error messages
│   ├── orchestration/
│   │   └── pipeline_orchestrator.py     # central conductor — full lifecycle in-memory
│   └── pipeline/
│       ├── deduplicator.py              # listing_link dedup + seen_count upsert
│       ├── html_stripper.py             # regex HTML → plain text
│       ├── location_fallback.py         # Apify location + regex fallback
│       ├── inserter.py                  # bulk insert into jobs table
│       └── pre_filter.py               # FR-10/11/12 phrase matching rules
├── config/
│   ├── agent.yaml                       # Apify actor config + run_input (legacy; actor_id now lives in pipeline_config DB row)
│   ├── profile.yaml                     # legacy — eligibility flags now live in pipeline_config DB table (key='profile')
│   └── phrase_lists.yaml               # curated phrase lists for FR-10/11/12 (still file-based)
├── scripts/
│   ├── run_pipeline.py                  # fetch → dedup → insert → prefilter
│   ├── run_cycle.py                     # full pipeline entry point (fetch + evaluate + export)
│   ├── recompute_ats_decisions.py       # re-score existing evals without LLM calls
│   ├── evaluate_ats_accuracy.py         # precision/recall audit against gold labels
│   └── check_llm_provider.py           # LLM config diagnostics (--dry-run-config, --live-test)
├── data/
│   ├── ats_gold_labels.csv              # 5-label ground truth (needs expansion to 20–50)
│   └── ats_gold_labels_template.csv     # template for adding new labels
├── scratch/
│   └── verify_ats_match_proof.py        # verify proof rows exist for valid evaluations
├── tests/
│   ├── conftest.py
│   ├── unit/
│   │   ├── test_html_stripper.py
│   │   ├── test_location_fallback.py
│   │   └── test_pre_filter.py
│   └── integration/
│       ├── conftest.py
│       ├── test_db_connection.py
│       ├── test_apify_fetch.py
│       ├── test_deduplicator.py
│       └── test_inserter.py
├── sql_migrations/
│   ├── setup/                               # Fresh DB setup — run these 5 files in order on any new Supabase project
│   │   ├── 01_tables.sql                    # all 6 tables at current schema state (enums, user_id, constraints)
│   │   ├── 02_indexes.sql                   # all indexes incl. per-user is_latest partial unique index
│   │   ├── 03_rls.sql                       # enable RLS + ownership policies on all 6 tables
│   │   ├── 04_views.sql                     # all 5 views with security_invoker = true
│   │   └── 05_rpcs.sql                      # increment_seen_batch (user-scoped) + 9 analytics RPCs (SECURITY INVOKER)
│   └── migrations/                          # Historical dev journey — incremental changes applied to the running DB
│       ├── schema_preprocessing.sql         # original: jobs, resume_versions, v_pending_jobs
│       ├── schema_dedup_helpers.sql         # original: increment_seen_batch() RPC
│       ├── schema_openclaw_processing.sql   # original: job_evaluations, pipeline_runs, v_ranked_jobs
│       ├── add_ats_requirement_matches.sql  # proof layer table + indexes
│       ├── add_ats_match_proof_view.sql     # v_ats_match_proof view
│       ├── add_ats_dashboard_summary_view.sql # v_ats_evaluation_summary view
│       ├── add_work_authorization.sql       # work_authorization JSONB on resume_versions
│       ├── add_relocation_notes.sql         # relocation_preference + relocation_notes on resume_versions
│       ├── update_pending_jobs_view_priority.sql # priority column (pass=0, ambiguous=1) on v_pending_jobs
│       ├── add_resume_structured_fields.sql # relocation/work-auth structured fields on resume_versions (PII columns later dropped)
│       ├── add_all_evaluated_jobs_view.sql  # v_all_evaluated_jobs — full eval history (no is_latest filter)
│       ├── rename_views.sql                 # rename openclaw_* to pipeline_runs, v_pending_jobs, v_ranked_jobs, v_all_evaluated_jobs
│       ├── add_application_stage.sql        # application_stage column on jobs (7 values)
│       ├── update_ranked_jobs_view.sql      # add application_stage to v_ranked_jobs
│       ├── update_ats_summary_view.sql      # add application_stage + notes to v_ats_evaluation_summary
│       ├── add_pipeline_config.sql          # pipeline_config table (key/value JSONB); seeds apify, pipeline, profile rows
│       ├── add_analytics_rpcs.sql           # 9 aggregate SQL functions for Analytics page
│       ├── drop_resume_pii_columns.sql      # drops name, email, phone, linkedin_url, github_url from resume_versions
│       ├── add_is_latest_unique_index.sql   # partial unique index on job_evaluations(job_id) WHERE is_latest=true
│       ├── add_user_id_columns.sql          # Phase 2.2: user_id FK on all 6 tables
│       ├── backfill_user_id.sql             # Phase 2.2: backfill existing rows with owner UUID
│       ├── fix_unique_constraints.sql       # Phase 2.2: NOT NULL + UNIQUE(listing_link,user_id) + pipeline_config composite PK
│       ├── update_is_latest_index_multiuser.sql # Phase 2.2: replace is_latest index with (job_id, user_id) variant
│       ├── enable_rls_policies.sql          # Phase 2.2: RLS + ownership policies on all 6 tables
│       ├── recreate_views_security_invoker.sql  # Phase 2.2: all 5 views with security_invoker = true + user_id in SELECT
│       ├── update_rpcs_user_scoped.sql      # Phase 2.2: analytics RPCs → SECURITY INVOKER; increment_seen_batch + p_user_id
│       ├── add_consent_audit_columns.sql    # Phase 2.2: consent_provider + consent_text_version on resume_versions (GDPR audit trail)
│       ├── add_performance_indexes.sql      # Phase 2.2: multi-tenant query indexes on jobs + job_evaluations + ats_requirement_matches
│       ├── add_platform_config.sql          # operator platform_config table + apify_max_items_ceiling seed + RLS
│       ├── add_platform_run_limits.sql      # platform_config seeds: per_user_cooldown_minutes + daily_cap_per_user
│       ├── add_platform_evaluation_ceilings.sql  # platform_config seeds: max_evaluations_ceiling + max_concurrent_evaluations_ceiling
│       └── add_global_concurrent_cap.sql         # platform_config seed: global_concurrent_runs_cap
├── docs/
│   └── bhargav_handoff/                 # 12 Team 2 handoff docs (architecture, schema, runbook, etc.)
├── dashboard/                           # Next.js dashboard (see dashboard/README.md)
├── .env                                 (gitignored)
├── requirements.txt
└── CLAUDE.md
```

**New DB:** run `setup/01_tables.sql` → `02_indexes.sql` → `03_rls.sql` → `04_views.sql` → `05_rpcs.sql` in order.

**Migration order (historical dev DB):** `migrations/schema_preprocessing.sql` → `schema_dedup_helpers.sql` → `schema_openclaw_processing.sql` → `add_ats_requirement_matches.sql` → `add_ats_match_proof_view.sql` → `add_ats_dashboard_summary_view.sql` → `add_work_authorization.sql` → `add_relocation_notes.sql` → `update_pending_jobs_view_priority.sql` → `add_resume_structured_fields.sql` → `add_all_evaluated_jobs_view.sql` → `rename_views.sql` → `add_application_stage.sql` → `update_ranked_jobs_view.sql` → `update_ats_summary_view.sql` → `add_pipeline_config.sql` → `add_analytics_rpcs.sql` → `drop_resume_pii_columns.sql` → `add_is_latest_unique_index.sql` → `add_user_id_columns.sql` → `backfill_user_id.sql` → `fix_unique_constraints.sql` → `update_is_latest_index_multiuser.sql` → `enable_rls_policies.sql` → `recreate_views_security_invoker.sql` → `update_rpcs_user_scoped.sql` → `add_consent_audit_columns.sql` → `add_performance_indexes.sql` → `add_platform_config.sql` → `add_platform_run_limits.sql` → `add_platform_evaluation_ceilings.sql` → `add_global_concurrent_cap.sql`

## Database Schema

### `jobs` table (core state machine)

- `jd` — HTML-stripped plain text
- `listing_link` — UNIQUE(listing_link, user_id); dedup key scoped per user
- `prefilter_decision` — `not_run` → `pass | ambiguous | discard | error`
- `agent_status` — `not_ready` → `pending` → `in_progress | skipped` → `evaluated | error`
- `final_bucket` — `QUALIFIED | AMBIGUOUS | DISQUALIFIED`
- `latest_ats_score`, `latest_evaluated_at` — denormalized from `job_evaluations.is_latest = true`
- `prefilter_reasons` / `disqualifier_flags` — JSONB arrays of `{reason_code, reason_text}`
- `application_stage` — `saved` (default) → `applied | interviewing | offered | rejected | withdrawn | not_applied`; editable from dashboard via `PATCH /api/jobs/[id]`
- `is_bookmarked` (bool), `notes` (text) — also editable from dashboard

### `job_evaluations` table

One row per evaluation per job. `is_latest = true` marks the active evaluation.

Scoring columns: `ats_score`, `decision`, `confidence`, `tech_stack_score`, `seniority_score`, `domain_score`, `clearance_score`, `overall_fit_score`, `hard_gate_found`, `matched_required_skills`, `missing_required_skills`, `matched_preferred_skills`, `missing_preferred_skills` (JSONB), `reasoning_summary`, `recommendation`, `top_strengths`, `top_gaps`, `risk_flags`.

### `ats_requirement_matches` table (proof layer)

One row per requirement per evaluation. Key columns: `evaluation_id`, `job_id`, `resume_id`, `requirement_type` (tech_stack/seniority/domain/clearance), `requirement_importance` (HARD_GATE/REQUIRED/PREFERRED/RESPONSIBILITY), `requirement_text`, `matched` (bool), `match_strength` (EXACT/STRONG/PARTIAL/WEAK/NONE), `jd_evidence_quote`, `resume_evidence_quote`, `score_awarded`, `max_score`, `explanation`, `uncertainty_reason`.

### `pipeline_runs` table

One row per evaluation batch. Key columns: `run_type` (scheduled/manual/reprocess), `model_name`, `resume_id`, `status` (started/completed/failed), `input_count`, `evaluated_count`, `qualified_count`, `ambiguous_count`, `disqualified_count`, `error_count`, `started_at`, `completed_at`.

### Dashboard views (read-only contracts)

| View | Purpose | Dashboard page |
|---|---|---|
| `v_ranked_jobs` | All evaluated jobs; filter to QUALIFIED+AMBIGUOUS for approved | Approved Jobs, All Jobs |
| `v_ats_evaluation_summary` | Per-evaluation proof counts (matched/missing/hard-gate stats) | ATS Summary page |
| `v_ats_match_proof` | Per-requirement rows with evidence quotes | Proof Drawer |

**Critical:** Dashboard must never recompute scores. Trust the views. Python backend is the sole source of truth for all scoring.

## ATS Scoring Engine

### Supported role types

The scoring formula is calibrated for **technical IC and architect roles only**. Non-technical roles (Business Analyst, Product Manager, Consultant, Program Manager) will be systematically under-scored because tech stack gets 45% weight with no neutralization rule. See `FINDINGS.md` for the full breakdown and the open question on making weights configurable.

✅ Correct: Software/Backend/Frontend/Full Stack Engineer, Data/ML Engineer, DevOps/SRE, Solutions/Cloud Architect
⚠️ Distorted: Technical Consultant (may land AMBIGUOUS when qualified)
❌ Broken: Business Analyst, Product Manager, Consultant, Program/Project Manager

### Dimensions and weights (total 100 points)

| Dimension | Weight | Notes |
|---|---|---|
| Tech Stack | **45%** | Frameworks, languages, tools — no neutralization, always applied |
| Seniority | **30%** | Years of experience, leadership — always applied |
| Domain | **15%** | Industry fit — substituted with 70 if job doesn't require it |
| Clearance | **10%** | Security clearance — substituted with 70 if job doesn't require it |

### Decision buckets

- **QUALIFIED** — ATS score ≥ 70 AND no hard gate failure
- **AMBIGUOUS** — ATS score 40–69 AND no hard gate failure
- **DISQUALIFIED** — ATS score < 40 OR core skill family absent OR true hard gate failed

### Decision modes (`ATS_DECISION_MODE` env var)

- `practical` (default) — forgives minor gaps; years-of-exp gaps and missing preferred skills reduce score but don't auto-disqualify
- `strict` — any required skill gap or YoE gap → automatic DISQUALIFIED
- `aggressive` — lower thresholds, heavily favors candidate

### True hard gates (force DISQUALIFIED in all modes)

Active security clearance required, ITAR/citizenship conflicts, work authorization issues, mandatory degrees/licenses, years-of-experience gap > 1 year (e.g. 3.5yr candidate vs 5yr requirement → hard gate; 3.5yr vs 4yr → score penalty only). Location/onsite requirements are **never** a hard gate — governed by relocation preference rules, score penalty only.

### Source of truth file

`src/contracts/job_evaluation_contract.py` — contains `LLMEvaluationResponse` (Pydantic), `compute_ats_score()`, `assign_final_bucket()`, hard gate detection, and proof row generation. **Do not duplicate this logic in the dashboard.**

## Pipeline Logic

### Pre-filter rules (Team 1, zero LLM cost)

| Rule | Trigger flag | Reason code |
|---|---|---|
| FR-10: Sponsorship | `eligibility.sponsorship_needed = true` | `SPONSORSHIP_NOT_OFFERED` |
| FR-11: ITAR | `eligibility.itar_eligible = false` | `ITAR_RESTRICTION` |
| FR-12: Active clearance | `clearance_current = false` | `ACTIVE_CLEARANCE_REQUIRED` |

FR-12: if `clearance_eligible = true`, only "active required on day one" phrases discard; conditional phrases pass as `ambiguous`.

After pre-filter: `discard` → `agent_status = 'skipped'`, `final_bucket = 'DISQUALIFIED'`; `pass/ambiguous` → `agent_status = 'pending'`.

### Evaluation flow

1. Reads `v_pending_jobs` (`prefilter_decision IN ('pass','ambiguous') AND agent_status = 'pending' AND jd IS NOT NULL`)
2. Fires up to `max_concurrent_evaluations` LLM calls in parallel using `asyncio.gather` + `asyncio.Semaphore`. Each coroutine sends job JD + active resume to the LLM and awaits the structured JSON response.
3. `flatten_llm_json()` normalises common LLM quirks (nested sections, boolean coercion) before Pydantic validation; truly malformed responses → marked `error`
4. Python engine computes `ats_score`, `final_bucket`, hard gate decision
5. Explodes validated JSON into individual rows in `ats_requirement_matches`
6. Writes back to `job_evaluations` (is_latest), updates `jobs` denormalized columns, inserts run record to `pipeline_runs`

## Configuration Files

- **`pipeline_config` DB table** — primary config store; three rows keyed `apify`, `pipeline`, `profile`. Both the Python pipeline (`src/config_loader.py`) and the dashboard Settings page read from and write to this table.
- `config/phrase_lists.yaml` — phrase lists for FR-10/11/12; still file-based (not in DB); full phrases only, never single keywords
- `config/profile.yaml` — **legacy**; superseded by the `profile` row in `pipeline_config`. Kept for reference only.
- `config/pipeline.yaml` — **legacy**; superseded by the `pipeline` row in `pipeline_config`. Key settings: `max_jobs_per_run`, `max_concurrent_evaluations` (default 5), `stop_on_quota_error`.
- `config/agent.yaml` — **legacy**; superseded by the `apify` row in `pipeline_config`. `actor_id` is stored in the `apify` config row and read at runtime by `apify_client.py` — not hardcoded.

## Environment Variables

```
# Supabase
SUPABASE_URL=
SUPABASE_SERVICE_ROLE_KEY=

# Apify (Team 1)
APIFY_TOKEN=
APIFY_ACTOR_ID=       # Global fallback — used when actor_id is absent from a user's apify pipeline_config row

# LLM (Team 2) — provider is fully pluggable, no code changes needed to switch
LLM_PROVIDER=anthropic          # anthropic | openai | deepseek | qwen | openai_compatible | ollama
LLM_MODEL=                      # e.g. claude-sonnet-4-6, gpt-4o, qwen2.5:7b
LLM_MAX_TOKENS=12000
LLM_TEMPERATURE=0

ANTHROPIC_API_KEY=
OPENAI_API_KEY=
DEEPSEEK_API_KEY=
QWEN_API_KEY=
OPENAI_COMPATIBLE_API_KEY=
OPENAI_COMPATIBLE_BASE_URL=
OLLAMA_BASE_URL=http://localhost:11434

# Pipeline user identity (required for all pipeline runs)
PIPELINE_USER_ID=              # Supabase Auth UUID of the account that owns pipeline rows
                               # Validated at startup — must exist in auth.users

# ATS engine behavior
ATS_PROOF_LAYER_ENABLED=true
ATS_DECISION_MODE=practical     # practical | strict | aggressive

# Dashboard session security
SESSION_COOKIE_SECRET=           # Required: random 48-byte secret for HMAC-SHA256 signing of jha_last_active cookie
                                 # Generate: openssl rand -base64 48
SESSION_INACTIVITY_TIMEOUT_MINUTES=120  # Optional: inactivity timeout in minutes (default 120)
```

## LLM Diagnostics

```bash
# Validate config without spending tokens
python scripts/check_llm_provider.py --dry-run-config

# Test with a different provider
python scripts/check_llm_provider.py --dry-run-config --llm-provider ollama --llm-model qwen2.5:7b

# Live API test (spends tokens)
python scripts/check_llm_provider.py --live-test
```

## ATS Accuracy Auditing

```bash
# Run metrics against gold labels (data/ats_gold_labels.csv)
python scripts/evaluate_ats_accuracy.py

# Dry-run recompute of existing evaluations (no DB writes)
python scripts/recompute_ats_decisions.py --gold-only

# Apply recompute (mutates DB)
python scripts/recompute_ats_decisions.py --gold-only --apply

# Verify proof rows exist for all valid evaluations
python scratch/verify_ats_match_proof.py
```

Current baseline (5 labels — not statistically significant): 80% accuracy, 100% precision, 100% recall. Target: 20–50 labels.

## Decision Reason Codes

`DUPLICATE_POSTING` | `SPONSORSHIP_NOT_OFFERED` | `ITAR_RESTRICTION` | `ACTIVE_CLEARANCE_REQUIRED` | `IMPLICIT_DISQUALIFIER` | `LOW_FIT_SCORE`

## Known Limitations

- Gold label dataset has only 5 examples; cannot claim production-grade accuracy until 20–50 labeled
- Local LLMs (Ollama 7B/13B) have higher JSON validation failure rates (~1–2% expected even with cloud models)
- `SUPABASE_SERVICE_ROLE_KEY` bypasses RLS — must stay backend-only; dashboard must never receive it
- Do not build auto-apply automation; ATS engine is a pre-filter, not a hiring manager
- **Scoring bias:** formula is calibrated for technical roles only; non-technical roles are mis-bucketed (see `FINDINGS.md`)
- **Doc/code discrepancy (resolved):** earlier docs stated weights of 55/25/10/10; actual code is 45/30/15/10 — all docs corrected, see `FINDINGS.md`
