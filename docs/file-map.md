# Pipeline File Map

This document outlines the purpose of the key files in the OpenClaw ATS engine.

## Orchestration

*   **`scripts/run_openclaw_cycle.py`**
    *   **Purpose**: The main entry point to run the pipeline.
    *   **Inputs**: Env vars (e.g. `ATS_DECISION_MODE`).
    *   **Outputs**: Triggers Python functions natively.
    *   **Tables Touched**: Indirectly manages all via modules.
    *   **Dashboard Dependency**: No.
    *   **Modify?**: No.

*   **`src/orchestration/openclaw_orchestrator.py`**
    *   **Purpose**: The central conductor. Calls fetch, dedup, insert, prefilter, evaluate, and save modules directly.
    *   **Inputs**: Config dictionary.
    *   **Outputs**: Executed stages, database commits.
    *   **Tables Touched**: Reads `resume_versions`, updates `jobs`, inserts `job_evaluations`, `ats_requirement_matches`.
    *   **Dashboard Dependency**: No.
    *   **Modify?**: No.

*   **`scripts/run_pipeline.py`**
    *   **Purpose**: Team 1 pipeline runner — fetch → dedup → insert → prefilter. Does not run LLM evaluation. Use `--reprocess` to re-run the pre-filter on all existing jobs (e.g. after updating `phrase_lists.yaml`).
    *   **Modify?**: No.

## Core Logic

*   **`src/contracts/job_evaluation_contract.py`**
    *   **Purpose**: The absolute source of truth for all Python scoring, bucket decision logic, and ATS Proof generation. Contains the Pydantic schemas.
    *   **Inputs**: LLM JSON.
    *   **Outputs**: Validated `LLMEvaluationResponse`, numerical `ats_score`, `final_bucket`.
    *   **Tables Touched**: None directly (returns objects to orchestrator).
    *   **Dashboard Dependency**: No (but defines what the dashboard receives).
    *   **Modify?**: No (unless modifying ATS scoring thresholds).

## Setup

*   **`scripts/seed_active_resume.py`**
    *   **Purpose**: Seeds the `resume_versions` table from a local `local_resume.txt` file. Disables all current active resumes first, then inserts the new one as `is_active = true`. Run this once before the first pipeline execution, and any time the resume is updated.
    *   **Inputs**: `local_resume.txt` in the repo root, Supabase env vars.
    *   **Outputs**: Updated `resume_versions` table.
    *   **Modify?**: No.

*   **`scripts/openclaw_job_harvest_entrypoint.sh`**
    *   **Purpose**: Bash harness for scheduled/unattended execution. Validates `.env` existence, venv activation (with WSL fallback to `.venv_wsl`), and that the cycle script exists, then runs `scripts/run_openclaw_cycle.py` with output appended to `logs/openclaw_job_harvest.log`.
    *   **Modify?**: Only to update the log path or venv path for your environment.

*   **`scripts/register_openclaw_job_harvest_cron.sh`**
    *   **Purpose**: Registers the pipeline as a recurring job with the OpenClaw CLI scheduler (every 4 hours). Runs `openclaw doctor --fix` first, then `openclaw cron add`. Falls back to `~/.npm-global/bin/openclaw` if the CLI isn't in PATH.
    *   **Modify?**: Only to change the schedule interval.

## Utilities & Auditing

*   **`scratch/verify_ats_match_proof.py`**
    *   **Purpose**: Script to verify that valid evaluations have proof rows and invalid ones do not.
    *   **Modify?**: No.

*   **`scripts/evaluate_ats_accuracy.py`**
    *   **Purpose**: Compares engine output to human gold labels.
    *   **Inputs**: Database `v_ats_evaluation_summary`, `data/ats_gold_labels.csv`.
    *   **Outputs**: CLI metrics (Accuracy, Precision, Recall).
    *   **Modify?**: No.

*   **`scripts/recompute_ats_decisions.py`**
    *   **Purpose**: Fast utility to apply new Python scoring rules to existing LLM evaluations without spending Anthropic API credits.
    *   **Inputs**: Supabase `job_evaluations`.
    *   **Outputs**: Updated `job_evaluations` and `jobs` rows.
    *   **Tables Touched**: `job_evaluations`, `jobs`.
    *   **Dashboard Dependency**: No (but it updates the views the dashboard uses).
    *   **Modify?**: No.

## Data

*   **`data/ats_gold_labels.csv`**
    *   **Purpose**: The 5-label ground truth dataset for accuracy auditing.
    *   **Modify?**: Yes, when expanding the dataset for larger audits (20-50 labels).

*   **`data/ats_gold_labels_template.csv`**
    *   **Purpose**: Template for adding new gold labels.
    *   **Modify?**: Use as a base for new labels.

## SQL Migrations (The Database Contract)

*   **`sql_migrations/add_ats_requirement_matches.sql`**
    *   **Purpose**: Defines the `ats_requirement_matches` table.
*   **`sql_migrations/add_ats_match_proof_view.sql`**
    *   **Purpose**: Defines `v_ats_match_proof` view.
    *   **Dashboard Dependency**: YES. Dashboard uses this for the Proof Drawer.
*   **`sql_migrations/add_ats_dashboard_summary_view.sql`**
    *   **Purpose**: Defines `v_ats_evaluation_summary` view.
    *   **Dashboard Dependency**: YES. Dashboard uses this for the ATS summary page.
