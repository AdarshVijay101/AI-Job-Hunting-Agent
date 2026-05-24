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

**Team 1 (script pipeline) is complete.** The full fetch → dedup → preprocess → pre-filter pipeline is built and tested. `v_openclaw_pending_jobs` is live and populated.

Team 2 (OpenClaw agent) picks up from here — see `README.md` for the handoff contract.

## What This Is

Job Harvest Agent (JHA) — an automated pipeline that fetches job postings via Apify, applies deterministic script-based pre-filtering, then runs an OpenClaw LLM agent to score and rank remaining postings against a user's profile. Output is a ranked "approved list" delivered via notification.

## Running the Pipeline

```bash
# Normal run (fetch → dedup → insert → prefilter new jobs only)
python scripts/run_pipeline.py

# Reprocess all existing jobs through pre-filter (e.g. after updating phrase_lists.yaml)
python scripts/run_pipeline.py --reprocess
```

## Testing

**TDD is the default.** Write tests before implementing any new module. Red → green → refactor.

```bash
# Unit tests — no external deps, always fast
pytest tests/unit/ -v

# Integration tests — require .env with Supabase + Apify credentials
pytest tests/ -m integration -v

# All non-integration tests (same as unit-only)
pytest tests/ -m "not integration" -v
```

Unit tests cover `html_stripper`, `location_fallback`, and `pre_filter` (pure functions, no DB).  
Integration tests cover `db_connection`, `apify_fetch`, `deduplicator`, and `inserter`.

## Architecture

The system uses a **two-team model** with Supabase (PostgreSQL) as the sole communication layer between teams. There are no direct calls between the script layer and the agent.

```
[Scheduler] → [Apify fetch] → [Deduplicator] → [Preprocessor] → [Pre-filter scripts]
                                                                          ↓
                                                               [Supabase: jobs table]
                                                                          ↓
                                              [OpenClaw agent reads v_openclaw_pending_jobs]
                                                                          ↓
                                                         [job_evaluations table + notifications]
```

**Script layer (Team 1) owns:** `jobs`, `resume_versions`, `v_openclaw_pending_jobs` view  
**OpenClaw layer (Team 2) owns:** `job_evaluations`, `openclaw_agent_runs`, `v_openclaw_ranked_jobs` view

## Repository Structure

```
job-hunt-agent/
├── src/
│   ├── db.py                        # shared Supabase client
│   ├── fetch/
│   │   └── apify_client.py          # Apify REST fetch + field normalization
│   └── pipeline/
│       ├── deduplicator.py          # listing_link dedup + seen_count upsert
│       ├── html_stripper.py         # regex HTML → plain text
│       ├── location_fallback.py     # Apify location + regex fallback
│       ├── inserter.py              # bulk insert into jobs table
│       └── pre_filter.py            # FR-10/11/12 phrase matching rules
├── config/
│   ├── agent.yaml                   # Apify actor config + run_input
│   ├── profile.yaml                 # user eligibility flags (controls pre-filter rules)
│   └── phrase_lists.yaml            # curated phrase lists for FR-10/11/12
├── scripts/
│   └── run_pipeline.py              # full pipeline runner
├── tests/
│   ├── conftest.py                  # load_dotenv for all tests
│   ├── unit/
│   │   ├── test_html_stripper.py    # 12 tests — pure functions, no DB
│   │   ├── test_location_fallback.py # 10 tests — pure functions, no DB
│   │   └── test_pre_filter.py       # 7 tests  — pure functions, no DB
│   └── integration/
│       ├── conftest.py              # supabase_client fixture
│       ├── test_db_connection.py    # Phase 1 — tables/views accessible
│       ├── test_apify_fetch.py      # Phase 2 — live Apify call
│       ├── test_deduplicator.py     # Phase 3 — insert/dedup/seen_count
│       └── test_inserter.py         # Phase 4 — insert + html strip + status
├── sql_migrations/
│   ├── schema_preprocessing.sql     # Team 1 tables + handoff view
│   ├── schema_openclaw_processing.sql  # Team 2 tables + ranked view
│   └── schema_dedup_helpers.sql     # increment_seen_batch() RPC function
├── .env                             (gitignored)
├── requirements.txt
├── CLAUDE.md
├── PLAN.md
└── Job_Harvest_Agent_SRS_v1.3.md
```

## Database Schema

Run migrations in order: `schema_preprocessing.sql` → `schema_dedup_helpers.sql` → `schema_openclaw_processing.sql`.

### `jobs` table (core state machine)

Key columns and their lifecycle:
- `jd` — HTML-stripped plain text (HTML is never stored)
- `listing_link` — UNIQUE; used for deduplication (upsert on conflict)
- `prefilter_decision` — `not_run` → `pass | ambiguous | discard | error`
- `agent_status` — `not_ready` → `pending` → `in_progress | skipped` → `evaluated | error`
- `final_bucket` — set by OpenClaw: `QUALIFIED | AMBIGUOUS | DISQUALIFIED`
- `latest_ats_score`, `latest_evaluated_at` — denormalized from `job_evaluations.is_latest = true`
- `prefilter_reasons` / `disqualifier_flags` — JSONB arrays of `{reason_code, reason_text}`

### `job_evaluations` table

One row per evaluation per job. `is_latest = true` marks the current evaluation. Before inserting a new evaluation for a job, set `is_latest = false` on prior rows for that `job_id`.

Scoring dimensions (each 0–100): `tech_stack_score`, `seniority_score`, `domain_score`, `clearance_score`, `overall_fit_score` → aggregate `ats_score`.

### Handoff view

`v_openclaw_pending_jobs` filters to `prefilter_decision IN ('pass', 'ambiguous') AND agent_status = 'pending' AND jd IS NOT NULL`. OpenClaw reads only this view each run.

## Pipeline Logic

### Pre-filter rules (script layer, zero LLM cost)

Three rules, each gated by `config/profile.yaml` eligibility flags:

| Rule | Trigger flag | Discard reason code |
|---|---|---|
| FR-10: Sponsorship | `eligibility.sponsorship_needed = true` | `SPONSORSHIP_NOT_OFFERED` |
| FR-11: ITAR | `eligibility.itar_eligible = false` | `ITAR_RESTRICTION` |
| FR-12: Active clearance | `clearance_current = false` | `ACTIVE_CLEARANCE_REQUIRED` |

FR-12 nuance: if `clearance_eligible = true`, only "active required on day one" phrases discard; conditional phrases (`"ability to obtain"`, `"clearable"`) pass through as `ambiguous`.

Phrase lists in `config/phrase_lists.yaml` use **full phrases only** — never single keywords.

After pre-filter:
- `discard` → `agent_status = 'skipped'`, `final_bucket = 'DISQUALIFIED'`
- `pass` → `agent_status = 'pending'`
- `ambiguous` → `agent_status = 'pending'`, `disqualifier_flags` populated

### OpenClaw agent reasoning (Team 2)

1. **Implicit disqualifier detection** — contextual signals not catchable by keyword matching
2. **5-dimension scoring** — tech stack, seniority, domain, clearance, overall fit; each 0–100
3. **Decision** — `ats_score < llm_fit_threshold` → `DISQUALIFIED`; above → `QUALIFIED` or `AMBIGUOUS`
4. **Write-back** — update `jobs.latest_ats_score`, `jobs.final_bucket`, `jobs.agent_status = 'evaluated'`

`llm_fit_threshold` is model-dependent and must be calibrated per LLM.

## Configuration Files

- `config/profile.yaml` — eligibility flags; controls which pre-filter rules run and how strictly
- `config/agent.yaml` — Apify actor ID, run_input parameters (timeRange, limit, titleSearch, etc.)
- `config/phrase_lists.yaml` — phrase lists for FR-10/11/12; user-editable, full phrases only

## Environment Variables

```
SUPABASE_URL=
SUPABASE_SERVICE_ROLE_KEY=
APIFY_TOKEN=
```

## Decision Reason Codes

`DUPLICATE_POSTING` | `SPONSORSHIP_NOT_OFFERED` | `ITAR_RESTRICTION` | `ACTIVE_CLEARANCE_REQUIRED` | `IMPLICIT_DISQUALIFIER` | `LOW_FIT_SCORE`

## Open Questions (for Team 2)

1. Which LLM is the primary target? (`llm_fit_threshold` calibration is model-specific)
2. Which notification channels are available on the deployment environment?
3. Maximum token budget per OpenClaw run? (Affects batch sizing)
