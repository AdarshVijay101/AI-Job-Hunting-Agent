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

## 7. Async Concurrent Evaluation

**The Issue**: The evaluation loop was fully sequential — each LLM call blocked the next. At ~20s per job, evaluating 20 jobs took ~7 minutes wall-clock time.

**The Fix**: The inner evaluation loop was replaced with `asyncio.gather` + `asyncio.Semaphore`. All jobs in a run now fire concurrently up to `max_concurrent_evaluations` (default 5, configurable in `config/openclaw.yaml`). An `asyncio.Lock` protects the shared stats dict. DB writes stay synchronous to avoid connection pool exhaustion.

**Async LLM client**: Added `call_llm_raw_async`, `_call_openai_async`, and `_call_anthropic_async` to `src/llm/llm_client.py` using `AsyncOpenAI` / `AsyncAnthropic`. The original sync `call_llm_raw` is untouched and still used by diagnostic scripts.

**Result**: 20-job runs that previously took ~7 minutes complete in ~2 minutes at concurrency=5.

---

## 8. Work Authorization Ground Truth

**The Issue**: The LLM was inferring visa/sponsorship status from contextual cues like university name or graduation year rather than from the candidate's actual authorization status. This caused inconsistent `sponsorship_conflict` flags across evaluations — the same candidate profile would be flagged as a conflict on one job and not another.

**The Fix**: Added a `work_authorization` JSONB column to `resume_versions` (`status`, `needs_sponsorship`, `notes`). The `assembleResumeText` function injects a `PROFILE METADATA` section into the resume text that the LLM receives, containing the exact authorization status. The system prompt was extended with explicit `WORK AUTHORIZATION RULES` that instruct the LLM to treat this metadata as ground truth and never infer visa status from other signals.

**Migration**: `sql_migrations/add_work_authorization.sql` — additive `ALTER TABLE`, no data loss.

---

## 9. Resume Manager — Work Authorization UI

**The Feature**: The Resume Manager page in the dashboard now includes a work authorization section: a status dropdown (OPT EAD, STEM OPT, H-1B, Green Card, US Citizen, TN, Other), a `Needs H-1B Sponsorship` checkbox, and a free-text notes field. The detail panel also displays these fields when viewing a resume.

**Files changed**: `dashboard/components/resumes/ResumeForm.tsx`, `dashboard/components/resumes/ResumeManager.tsx`, `dashboard/app/api/resumes/route.ts`, `dashboard/app/api/resumes/[id]/route.ts`, `dashboard/lib/utils/resume.ts`.

---

## 10. ATS Summary — Model Column

**The Issue**: All evaluations looked identical in the ATS Summary table — there was no way to know which LLM model had evaluated a given job, making it impossible to compare output quality across models.

**The Fix**: Added `model_name` to the `v_ats_evaluation_summary` view and surfaced it as a new column in the `AtsSummaryTable` component (rendered in monospace font, included in CSV export).

**Migration**: Requires `DROP VIEW IF EXISTS v_ats_evaluation_summary` before recreating it, since PostgreSQL does not allow adding a column in the middle of an existing view's select list.

---

## 11. Schema Fix — Optional LLM Self-Assessment Fields

**The Issue**: `llm_claimed_ats_score` and `llm_claimed_bucket` were declared as required non-nullable fields in `ComputedEvaluation`. Some models (e.g. DeepSeek) omitted these fields from their JSON response, causing the Pydantic validator to reject otherwise valid evaluations with a schema error.

**The Fix**: Both fields are now `Optional` in both `LLMEvaluationResponse` and `ComputedEvaluation`. They are debug-only fields — Python's computed score is the sole source of truth.

---

## Final Test Status
* **Unit/Integration Tests**: 130 tests passing.
* **Accuracy Metrics**: 80% accuracy, 100% precision, 100% recall on the 5-label smoke test.
* **Migration Compatibility**: All SQL schemas were applied additively, ensuring backward compatibility with legacy views.
