# Job Harvest Agent

An automated pipeline that fetches job postings via Apify, applies deterministic pre-filtering, then runs an LLM-driven ATS evaluation engine to score and rank postings against a candidate's profile. Output is a ranked, proof-backed list of qualified jobs surfaced through a Next.js dashboard.

---

## Architecture

```
[Scheduler / Manual]
        ↓
[scripts/run_openclaw_cycle.py]
        ↓
[src/orchestration/openclaw_orchestrator.py]
        │
        ├── 1. Fetch          — Apify actors → raw job postings
        ├── 2. Deduplicate    — listing_link dedup, seen_count upsert
        ├── 3. Insert         — HTML strip, location fallback → jobs table
        ├── 4. Pre-filter     — Phrase rules: sponsorship, ITAR, clearance
        ├── 5. LLM Extraction — LLM reads JD + resume → structured JSON evidence
        ├── 6. Pydantic Guard — Validates LLM JSON schema; failed evals logged safely
        ├── 7. Python Scoring — Deterministic ATS score + decision bucket
        ├── 8. Supabase Save  — job_evaluations + ats_requirement_matches
        └── 9. Notify         — Run summary
                ↓
[Dashboard reads 3 Supabase views — read-only]
```

**Key design principle:** The LLM is an evidence extractor only. It reads the JD and resume, then outputs structured JSON of requirement matches with exact quotes. Python deterministically computes all scores and decisions — nothing is trusted from the LLM's self-reported score or bucket.

---

## Quick Start

### Prerequisites
- Python 3.11+
- Node.js 20+ (dashboard only)
- Supabase project (URL + service role key)
- Apify token
- API key for your chosen LLM provider (Anthropic, OpenAI, etc.)

### Install

```bash
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
```

### Environment

Create `.env` in the repo root (already gitignored):

```env
# Supabase
SUPABASE_URL=https://<project-ref>.supabase.co
SUPABASE_SERVICE_ROLE_KEY=<service-role-key>

# Apify
APIFY_TOKEN=<apify-token>

# LLM — pick one provider, set its key
LLM_PROVIDER=anthropic          # anthropic | openai | deepseek | qwen | openai_compatible | ollama
LLM_MODEL=claude-sonnet-4-6
LLM_MAX_TOKENS=12000
LLM_TEMPERATURE=0

ANTHROPIC_API_KEY=
OPENAI_API_KEY=
DEEPSEEK_API_KEY=
QWEN_API_KEY=

# ATS engine
ATS_PROOF_LAYER_ENABLED=true
ATS_DECISION_MODE=practical     # practical | strict | aggressive
```

### Run Migrations

Run in order in the Supabase SQL editor:

```
sql_migrations/schema_preprocessing.sql           # jobs, resume_versions, v_openclaw_pending_jobs
sql_migrations/schema_dedup_helpers.sql           # increment_seen_batch() RPC
sql_migrations/schema_openclaw_processing.sql     # job_evaluations, openclaw_agent_runs, v_openclaw_ranked_jobs
sql_migrations/add_ats_requirement_matches.sql    # proof layer table
sql_migrations/add_ats_match_proof_view.sql       # v_ats_match_proof view
sql_migrations/add_ats_dashboard_summary_view.sql # v_ats_evaluation_summary view
sql_migrations/add_work_authorization.sql         # work_authorization JSONB on resume_versions
sql_migrations/add_relocation_notes.sql           # relocation_preference + relocation_notes on resume_versions
sql_migrations/update_pending_jobs_view_priority.sql # priority column on v_openclaw_pending_jobs
sql_migrations/add_resume_structured_fields.sql   # structured fields (name, email, linkedin, etc.) on resume_versions
sql_migrations/add_all_evaluated_jobs_view.sql    # v_openclaw_all_evaluated_jobs — full eval history per job
```

---

## Running the Pipeline

```bash
# Full cycle: fetch → dedup → insert → prefilter → evaluate
python scripts/run_openclaw_cycle.py

# With a different LLM provider (overrides .env for this run)
python scripts/openclaw_entrypoint.py --llm-provider openai --llm-model gpt-4o

# Team 1 only: re-run pre-filter on all jobs (e.g. after updating phrase_lists.yaml)
python scripts/run_pipeline.py --reprocess
```

---

## ATS Scoring

Scores are computed entirely in Python (`src/contracts/job_evaluation_contract.py`). The LLM's self-reported score is stored for debugging only and never used.

```
ATS score = tech_stack * 0.45 + seniority * 0.30 + domain * 0.15 + clearance * 0.10
```

| Dimension | Weight | Neutral fallback |
|---|---|---|
| Tech Stack | 45% | None — always applied |
| Seniority | 30% | None — always applied |
| Domain | 15% | Substituted with 70 if not required by JD |
| Clearance | 10% | Substituted with 70 if not required by JD |

**Decision buckets (practical mode):**
- `QUALIFIED` — score ≥ 70 and tech_stack_score ≥ 70
- `AMBIGUOUS` — score 55–69, or 40–54 with ≥ 3 transferable REQUIRED matches
- `DISQUALIFIED` — score < 40, or hard gate failed (clearance, ITAR, citizenship, mandatory degree)

> **Scope note:** The formula is calibrated for technical IC and architect roles. Business Analysts, PMs, and Consultants will be systematically under-scored. See `FINDINGS.md` for the open question on configurable weights.

---

## Testing

```bash
# Python — unit tests (no external deps)
pytest tests/unit/ -v

# Python — integration tests (require .env)
pytest tests/ -m integration -v

# Dashboard (Vitest)
cd dashboard && npx vitest run
```

---

## Dashboard

A read-only Next.js dashboard in `dashboard/`. Consumes three Supabase views:

| View | Dashboard page |
|---|---|
| `v_openclaw_ranked_jobs` | Approved Jobs |
| `v_ats_evaluation_summary` | ATS Summary |
| `v_ats_match_proof` | Proof Drawer (per-requirement evidence) |

```bash
# Dev
cd dashboard && npm run dev

# Docker (pull pre-built image)
IMAGE=<your-image-tag> docker compose up -d

# Docker (build from source)
docker compose -f docker-compose.yml -f docker-compose.build.yml up -d --build
```

---

## Utilities

```bash
# Validate LLM config without spending tokens
python scripts/check_llm_provider.py --dry-run-config

# Re-score historical evaluations without new LLM calls
python scripts/recompute_ats_decisions.py --gold-only          # dry run
python scripts/recompute_ats_decisions.py --gold-only --apply  # write to DB

# Accuracy audit against gold labels
python scripts/evaluate_ats_accuracy.py

# Verify proof rows are correctly linked to evaluations
python scratch/verify_ats_match_proof.py
```

---

## Documentation

All project docs are in `docs/`:

| File | Contents |
|---|---|
| `architecture.md` | Pipeline flow and layer responsibilities |
| `file-map.md` | Every file — purpose, inputs, whether to modify |
| `ats-engine.md` | Scoring formula, decision modes, hard gate logic |
| `schema.md` | Exact column contracts for all tables and views |
| `dashboard-requirements.md` | Which view → which page, UI spec |
| `runbook.md` | Commands, scheduling, troubleshooting |
| `limitations.md` | Known limitations and calibration status |
| `queries.md` | Ready-to-run SQL for all pages and debug cases |
| `changelog.md` | Architectural decision history |

See `FINDINGS.md` (repo root) for engineering discoveries made post-handoff.
