# Job Harvest Agent — Team 2 Handoff

This document is the starting point for Team 2 (OpenClaw agent). Team 1's script pipeline is complete. Your job is to build the LLM-driven evaluation layer that reads from `v_openclaw_pending_jobs` and writes results back.

---

A fully automated fetch-to-pre-filter pipeline driven by the OpenClaw cron scheduler:

```
[OpenClaw Cron]
       ↓ (every 4 hours)
[openclaw_job_harvest_entrypoint.sh]
       ↓
[run_openclaw_cycle.py]
       ↓
[run_pipeline.py] → [Apify fetch] → [Deduplicator] → [Preprocessor] → [Pre-filter scripts]
                                                                               ↓
                                                                    [Supabase: jobs table]
                                                                               ↓
                                                   [OpenClaw agent reads v_openclaw_pending_jobs]
                                                                               ↓
                                                              [job_evaluations table + notifications]
```

The orchestration operates as follows:
1. The **OpenClaw Gateway cron** triggers `scripts/openclaw_job_harvest_entrypoint.sh` every 4 hours.
2. The entrypoint invokes `scripts/run_openclaw_cycle.py` using the virtual environment Python.
3. `run_openclaw_cycle.py` runs the harvesting pipeline `scripts/run_pipeline.py`.
4. The pipeline fetches up to 200 jobs from Apify, deduplicates them, extracts details, runs pre-filters (sponsorship, ITAR, clearance), and inserts clean jobs into Supabase.
5. Survived jobs populate `v_openclaw_pending_jobs` where they are picked up and evaluated by the OpenClaw agent, writing results back to Supabase, exporting a CSV, and printing notification summaries.

---

## Setup

### Prerequisites

- Python 3.11+
- Supabase project (get URL + service role key from project settings)
- Apify token (Team 1's `.env` already has this)

### Install

```bash
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
```

### Environment

Create `.env` in the repo root (already gitignored):

```
SUPABASE_URL=https://<project-ref>.supabase.co
SUPABASE_SERVICE_ROLE_KEY=<service-role-key>
APIFY_TOKEN=<apify-token>
```

### Run Migrations

If starting from scratch, run these in order in the Supabase SQL editor:

```
sql_migrations/schema_preprocessing.sql      # jobs, resume_versions, v_openclaw_pending_jobs
sql_migrations/schema_dedup_helpers.sql      # increment_seen_batch() RPC
sql_migrations/schema_openclaw_processing.sql  # openclaw_agent_runs, job_evaluations, v_openclaw_ranked_jobs
```

If Team 1's migrations are already applied, only run `schema_openclaw_processing.sql`.

---

## The Handoff Contract

### What you read: `v_openclaw_pending_jobs`

Query this view at the start of every agent run. It returns only jobs that:
- Passed or were flagged ambiguous by the pre-filter scripts
- Have `agent_status = 'pending'`
- Have a non-null `jd` (plain text, HTML already stripped)

Key columns:

| Column | Type | Notes |
|---|---|---|
| `id` | uuid | Primary key — use this as `job_id` in `job_evaluations` |
| `company_name` | text | |
| `job_title` | text | |
| `location` | text | May be null for fully remote postings |
| `listing_link` | text | URL to the original posting |
| `jd` | text | Plain text, HTML stripped |
| `prefilter_decision` | text | `'pass'` or `'ambiguous'` |
| `disqualifier_flags` | jsonb | Non-empty for `ambiguous` jobs — array of `{reason_code, reason_text}` |

For `ambiguous` jobs, `disqualifier_flags` tells you *why* the pre-filter was uncertain (e.g., conditional clearance language). Your agent should weigh these when scoring.

### What you read: `resume_versions`

Owned by Team 1. Query for the active resume:

```sql
select * from resume_versions where is_active = true limit 1;
```

Use `resume_versions.id` as `resume_id` when inserting evaluations. This enables re-evaluation if the resume changes.

### What you write back

After evaluating a job, you must update two places:

**1. Insert a row into `job_evaluations`:**

```sql
-- Before inserting, mark prior evaluations for this job as not latest:
update job_evaluations set is_latest = false where job_id = '<job_id>';

-- Then insert:
insert into job_evaluations (
    job_id, resume_id, agent_run_id, model_name,
    ats_score, decision, confidence,
    tech_stack_score, seniority_score, domain_score, clearance_score, overall_fit_score,
    matched_required_skills, missing_required_skills,
    matched_preferred_skills, missing_preferred_skills,
    hard_gate_found, hard_gate_phrase,
    risk_flags, disqualification_reasons,
    reasoning_summary, recommendation,
    top_strengths, top_gaps,
    llm_output, is_latest
) values (
    '<job_id>', '<resume_id>', '<run_id>', '<model_name>',
    <ats_score>, '<QUALIFIED|AMBIGUOUS|DISQUALIFIED>', <confidence>,
    <tech>, <seniority>, <domain>, <clearance>, <overall>,
    '[]', '[]', '[]', '[]',
    false, null,
    '[]', '[]',
    '<summary>', '<recommendation>',
    '[]', '[]',
    '{}', true
);
```

**2. Update the `jobs` row:**

```sql
update jobs set
    agent_status        = 'evaluated',
    final_bucket        = '<QUALIFIED|AMBIGUOUS|DISQUALIFIED>',
    latest_ats_score    = <ats_score>,
    latest_evaluated_at = now()
where id = '<job_id>';
```

If your agent decides to skip a job (e.g., insufficient data), set `agent_status = 'error'` instead.

---

## Scoring Model

Each job gets five dimension scores (0–100), aggregated into a single `ats_score`:

| Dimension | What to measure |
|---|---|
| `tech_stack_score` | How well the required/preferred tech matches the candidate's skills |
| `seniority_score` | Whether the role's seniority level fits the candidate's experience |
| `domain_score` | Industry/domain alignment (fintech vs. defense vs. consumer, etc.) |
| `clearance_score` | Security clearance posture — penalize roles where it's unclear or elevated |
| `overall_fit_score` | Holistic gut-check; factors not captured by the other four |

Aggregate formula is yours to define. A simple mean is fine to start; weighted average once calibrated.

**Decision thresholds:**
- `ats_score >= llm_fit_threshold` → `QUALIFIED` (high confidence) or `AMBIGUOUS` (uncertain)
- `ats_score < llm_fit_threshold` → `DISQUALIFIED`

`llm_fit_threshold` lives in `config/agent.yaml`. It is model-dependent — calibrate it against a labeled sample before setting a value in production.

---

## Implicit Disqualifier Detection

Before scoring, scan the JD for contextual signals that phrase matching won't catch:

- Embedded citizenship requirements phrased as culture ("we are a mission-driven American company and require...")
- Defense-adjacent roles that don't use ITAR keywords
- Roles requiring clearance-adjacent experience ("SCIF experience preferred", "SAP programs")
- Contract-only positions disguised as FTE postings

If you detect a hard gate, set `hard_gate_found = true`, record the phrase in `hard_gate_phrase`, and route to `DISQUALIFIED` regardless of `ats_score`. Set the reason code `IMPLICIT_DISQUALIFIER` in `disqualification_reasons`.

---

## Agent Run Tracking

Create one row in `openclaw_agent_runs` at the start of each batch and update it when done:

```sql
-- On start:
insert into openclaw_agent_runs (run_type, model_name, resume_id, input_count)
values ('scheduled', '<model>', '<resume_id>', <n_jobs>)
returning id;  -- save this as agent_run_id

-- On completion:
update openclaw_agent_runs set
    status              = 'completed',
    evaluated_count     = <n>,
    qualified_count     = <n>,
    ambiguous_count     = <n>,
    disqualified_count  = <n>,
    error_count         = <n>,
    completed_at        = now()
where id = '<run_id>';
```

Pass `agent_run_id` to every `job_evaluations` insert for traceability.

---

## Ranked Output View

`v_openclaw_ranked_jobs` joins `jobs` and `job_evaluations` (latest only) and sorts:
1. `QUALIFIED` first, then `AMBIGUOUS`, then `DISQUALIFIED`
2. By `ats_score` descending within each bucket

Use this view for the notification payload and any dashboard queries.

---

## Decision Reason Codes

Use these values in `disqualification_reasons[].reason_code`:

| Code | Source |
|---|---|
| `SPONSORSHIP_NOT_OFFERED` | Set by Team 1 pre-filter (FR-10) |
| `ITAR_RESTRICTION` | Set by Team 1 pre-filter (FR-11) |
| `ACTIVE_CLEARANCE_REQUIRED` | Set by Team 1 pre-filter (FR-12) |
| `IMPLICIT_DISQUALIFIER` | Set by your agent (contextual detection) |
| `LOW_FIT_SCORE` | Set by your agent when `ats_score < threshold` |

---

## Running the Script Pipeline

You don't need to run this yourself, but for reference:

```bash
# Normal run — fetches new jobs and processes them through pre-filter
python scripts/run_pipeline.py

# Reprocess all jobs through pre-filter (e.g. after updating phrase_lists.yaml)
python scripts/run_pipeline.py --reprocess
```

---

## Open Questions

These need answers before production:

1. **Which LLM?** `llm_fit_threshold` calibration is model-specific and cannot be shared across models.
2. **Token budget per run?** Determines how many jobs can be batched per OpenClaw call.
3. **Notification channel?** Email, Slack, push — pick one and wire it to `v_openclaw_ranked_jobs`.
4. **Re-evaluation trigger?** Does a resume update automatically re-queue evaluated jobs, or is that manual?
