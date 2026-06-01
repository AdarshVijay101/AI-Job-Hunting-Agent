# OpenClaw Backend: Handoff for Bhargav

Welcome to the OpenClaw backend repository! This directory (`/docs/bhargav_handoff/`) contains everything you need to understand the backend architecture, the Supabase data contracts, and how to build the dynamic dashboard on top of this engine.

## What This Project Does
This project automatically fetches job listings from ATS platforms (Workday, Greenhouse, Lever, Ashby), deduplicates them, pre-filters out explicit mismatches (like sponsorship or strict security clearances), and then uses the configured LLM provider/model to evaluate the job description against a user's resume.

## What OpenClaw (Backend) Is Responsible For
- **Data Ingestion**: Pulling from Apify and inserting into Supabase.
- **LLM Evaluation**: Asking the LLM to extract granular evidence of matched and missing skills.
- **Deterministic Python Scoring**: Computing the final ATS score and decision bucket (`QUALIFIED`, `AMBIGUOUS`, `DISQUALIFIED`) using strict Python rules, not raw LLM guesses.
- **Proof Generation**: Creating requirement-by-requirement proof rows for every evaluated job, which you will display in the dashboard.
- **Database Maintenance**: Keeping the Supabase state clean and correctly joined.

## What The Dashboard Should Consume
The dashboard should **exclusively** read from Supabase views, primarily:
1. `v_openclaw_ranked_jobs` (for the main approved jobs list)
2. `v_ats_evaluation_summary` (for the ATS overview list)
3. `v_ats_match_proof` (for the granular requirement-by-requirement proof drawer)

## What You Should Not Change
- **Backend Logic**: Do not modify the Python scoring rules or orchestration scripts.
- **Supabase Schema**: Do not alter the tables, column names, or views. The backend code expects the schema to remain exactly as documented here.
- **Scoring**: Do not recalculate ATS scores or buckets in the frontend. Use the fields provided by the views (e.g. `ats_score`, `decision`, `hard_gate_found`).

## Current Project Status
* **OpenClaw Orchestrator**: Complete.
* **ATS Proof Layer**: Complete.
* **Python Scoring**: Live as the source of truth.
* **Practical Mode Active**: The engine intelligently handles years-of-experience gaps and missing preferred skills without automatically hard-disqualifying candidates.
* **Accuracy Smoke Test**: Currently passing our 5-label baseline with:
  * 80% exact accuracy
  * 100% precision
  * 100% recall
  * 0 false positives
  * 0 false negatives
* *Note: A larger 20–50 label audit is still needed before claiming production-grade accuracy.*

## Where To Start Reading Next
1. Read `01_SYSTEM_ARCHITECTURE.md` to understand the flow.
2. Review `04_SUPABASE_SCHEMA_AND_DASHBOARD_CONTRACT.md` for the exact SQL contracts you will build against.
3. Review `05_DASHBOARD_REQUIREMENTS_FOR_BHARGAV.md` for specific UI/UX requirements for the dashboard.
