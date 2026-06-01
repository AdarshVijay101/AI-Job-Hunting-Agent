# Project Status Summary: Job Hunt ATS Engine

This document outlines the final state of the backend ATS matching engine ahead of employer handoff.

## What is Complete
1. **OpenClaw Orchestrator**: The backend orchestrator is fully functional. The `scripts/run_openclaw_cycle.py` now seamlessly manages the entire lifecycle (Fetch, Deduplicate, Insert, Pre-Filter, Evaluate, Verification) natively without external shell calls.
2. **ATS Proof Layer**: The engine systematically parses, evaluates, and stores granular proof (line-by-line justification) behind every skill requirement. The Supabase `ats_requirement_matches` table is successfully persisting this data.
3. **Deterministic Python Scoring**: The source of truth for ATS bucketing (`QUALIFIED`, `AMBIGUOUS`, `DISQUALIFIED`) has been fully decoupled from the LLM. The LLM extracts data, but Python safely and deterministically calculates the final decision based on our rules engine.
4. **ATS Decision Modes**: Configurable strictness levels (`strict`, `practical`, `aggressive`) allow operators to control how hard gaps affect bucketing. `practical` mode is active, which intelligently handles gaps in years-of-experience or preferred skills without erroneously defaulting to hard disqualifications.
5. **Recompute Utility**: A fast, local Python utility (`scripts/recompute_ats_decisions.py`) recalculates decision buckets and hard-gate fields from existing LLM/proof data without new LLM calls, saving thousands of LLM API calls.

## What is Verified
* 126+ unit and integration tests are passing in `pytest`.
* **Accuracy Audit**: The audit correctly handles and reports false positives, false negatives, and matches against human labels.
* **Database State**: Latest valid evaluations have proof rows. Failed evaluations do not create proof rows. Historical retired valid evaluations may retain proof rows for audit history.
* **Pre-Filtering**: Known hard conflicts (like explicit sponsorship denial or strict security clearances) are discarded at the pre-filter stage correctly.

## Current Metrics
Based on the latest 5-label smoke test via `evaluate_ats_accuracy.py`:
* **Exact Accuracy**: 80%
* **Precision**: 100%
* **Recall**: 100%
* **False Positives**: 0
* **False Negatives**: 0

*Note: The engine leans conservative by design, correctly preserving employer safety.*

## Known Limitations
* With only 5 labeled gold jobs, the accuracy metrics are fragile and not fully representative of large-scale execution. We need 20–50 labels to conduct a robust calibration cycle. Do not loosen the ATS thresholds further until a larger dataset is labeled.
* The LLM can still occasionally output malformed JSON schema. This is caught and gracefully logged by the backend as a `failed_evaluation`, but it burns API credits.

## What Remains
1. Labeling 20–50 more jobs in the `ats_gold_labels.csv` to run a comprehensive, large-scale accuracy audit.
2. Expanding the `location_fallback.py` to handle edge-cases for international locations if the project scope expands outside the US.

## Dashboard / UI Scope (Bhargav's Scope)
**NO DASHBOARD WORK IS REQUIRED IN THIS REPOSITORY.**
All front-end UI and dashboard implementations are exclusively in Bhargav's scope. The backend has perfectly staged the data for him via:
1. `v_ats_evaluation_summary` (High-level dashboard overview)
2. `v_ats_match_proof` (Detailed drawer view showing line-by-line ATS match strength and evidence)
