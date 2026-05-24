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

In progress. The authoritative spec is `Job_Harvest_Agent_SRS_v1.3.md`. SQL migrations are in `sql_migrations/`. Scripts, agent code, and config files are being built phase by phase per `PLAN.md`.

## What This Is

Job Harvest Agent (JHA) — an automated pipeline that fetches job postings via Apify, applies deterministic script-based pre-filtering, then runs an OpenClaw LLM agent to score and rank remaining postings against a user's profile. Output is a ranked "approved list" delivered via notification.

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

## Database Schema

Run migrations in order: `schema_preprocessing.sql` first, then `schema_openclaw_processing.sql`.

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

Three rules, each gated by the user's `profile.yaml` eligibility flags:

| Rule | Trigger flag | Discard reason code |
|---|---|---|
| FR-10: Sponsorship | `eligibility.sponsorship_needed = true` | `SPONSORSHIP_NOT_OFFERED` |
| FR-11: ITAR | `eligibility.itar_eligible = false` | `ITAR_RESTRICTION` |
| FR-12: Active clearance | `clearance_current = false` | `ACTIVE_CLEARANCE_REQUIRED` |

FR-12 has nuance: if `clearance_eligible = true`, only "active required on day one" phrases discard; conditional phrases (`"ability to obtain"`, `"clearable"`) pass through as `ambiguous` for the agent.

Phrase lists use **full phrases only**, never single keywords. Bare `"TS/SCI"` alone is not a valid trigger phrase.

After pre-filter:
- `discard` → `agent_status = 'skipped'`, `final_bucket = 'DISQUALIFIED'`
- `pass` → `agent_status = 'pending'`
- `ambiguous` → `agent_status = 'pending'`, `disqualifier_flags` populated

### OpenClaw agent reasoning

1. **Implicit disqualifier detection** — contextual signals not catchable by keyword matching (e.g., defense-adjacent language, embedded citizenship requirements)
2. **5-dimension scoring** — tech stack, seniority, domain, clearance, overall fit; each 0–100 with a one-sentence reason
3. **Decision** — `ats_score < llm_fit_threshold` → `DISQUALIFIED`; above threshold → `QUALIFIED` or `AMBIGUOUS` based on confidence
4. **Write-back** — update `jobs.latest_ats_score`, `jobs.final_bucket`, `jobs.agent_status = 'evaluated'`

`llm_fit_threshold` is model-dependent and must be calibrated per LLM. The threshold in `agent.yaml` is not portable across models.

## Planned Configuration Files

- `profile.yaml` — user eligibility flags, YOE, skills, target roles, salary min, preferred locations
- `agent.yaml` — poll interval, Apify actor IDs, LLM model name, `llm_fit_threshold`, notification channel/endpoint
- `config/phrase_lists.yaml` — curated phrase lists for FR-10, FR-11, FR-12 rules; user-editable

## Decision Reason Codes

`DUPLICATE_POSTING` | `SPONSORSHIP_NOT_OFFERED` | `ITAR_RESTRICTION` | `ACTIVE_CLEARANCE_REQUIRED` | `IMPLICIT_DISQUALIFIER` | `LOW_FIT_SCORE`

## Implementation Order

When building out the codebase:
1. Run SQL migrations in Supabase
2. Script layer: HTML stripper → deduplicator → location fallback → pre-filter
3. OpenClaw agent: implicit disqualifier detection → 5-dimension scoring → write-back
4. Notification pipeline
5. Scheduler wiring

## Open Questions (from SRS)

1. Which LLM is the primary target? (Threshold calibration is model-specific)
2. Which notification channels are available on the deployment environment?
3. Maximum token budget per OpenClaw run? (Affects batch sizing)
