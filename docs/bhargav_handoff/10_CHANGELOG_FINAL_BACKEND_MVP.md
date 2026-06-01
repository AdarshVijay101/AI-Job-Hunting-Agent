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

## Final Test Status
* **Unit/Integration Tests**: 130 tests passing.
* **Accuracy Metrics**: 80% accuracy, 100% precision, 100% recall on the 5-label smoke test.
* **Migration Compatibility**: All SQL schemas were applied additively, ensuring backward compatibility with legacy views.
