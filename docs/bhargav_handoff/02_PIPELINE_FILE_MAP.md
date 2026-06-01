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
    *   **Purpose**: Legacy CLI wrapper. Should be deprecated/removed as `run_openclaw_cycle.py` now uses direct module imports.
    *   **Modify?**: Ignore or delete.

## Core Logic

*   **`src/contracts/job_evaluation_contract.py`**
    *   **Purpose**: The absolute source of truth for all Python scoring, bucket decision logic, and ATS Proof generation. Contains the Pydantic schemas.
    *   **Inputs**: LLM JSON.
    *   **Outputs**: Validated `LLMEvaluationResponse`, numerical `ats_score`, `final_bucket`.
    *   **Tables Touched**: None directly (returns objects to orchestrator).
    *   **Dashboard Dependency**: No (but defines what the dashboard receives).
    *   **Modify?**: No (unless modifying ATS scoring thresholds).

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
