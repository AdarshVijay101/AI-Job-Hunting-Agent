# Known Truths and Limitations

This document serves as an honest assessment of the system's current state, what works, and what still needs attention before full production deployment.

## What is Working Perfectly
* **Backend Stability**: The core architecture is fundamentally sound. Data moves reliably from Apify to Supabase to Claude and back.
* **Testing**: 75 Python unit tests and 212 dashboard tests are currently passing, covering everything from HTML stripping to edge cases in Python scoring modes.
* **Accuracy Baseline**: Our initial 5-label smoke test has improved from 60% to 80% exact accuracy. More importantly, our binary qualified precision and recall have both hit 100% on this small sample, meaning the engine correctly identified all qualified candidates without throwing false positives.
* **Recompute Utility**: We successfully decoupled ATS scoring from the LLM. If we need to adjust scoring thresholds, we can do it instantly locally via the recompute utility without spending a single dollar on new Anthropic API calls.
* **Separation of Concerns**: The backend handles all complex logic. The dashboard is entirely separated and insulated via read-only SQL views.

## Known Limitations (Do Not Ignore)

### 1. Data Size for Calibration
**Truth:** 5 labeled jobs is a smoke test, not a statistical guarantee.
**Limitation:** We cannot claim "production-grade accuracy" until we have labeled 20–50 jobs in `data/ats_gold_labels.csv` and run a full calibration cycle. The system currently leans conservative (practical mode) to protect the user from wasting time on bad applications, but we need more data to ensure we aren't being *too* strict on edge cases.

### 2. LLM Hallucinations / Schema Failures
**Truth:** The configured LLM provider/model is powerful, but it is still an LLM.
**Limitation:** The LLM will occasionally output malformed JSON or hallucinate a field. The backend catches the most common patterns automatically: `flatten_llm_json()` handles nested output grouped by prompt section headers, and `coerce_matched_boolean` handles match_strength strings in boolean fields. Truly malformed JSON (empty response, non-JSON output) is still caught by Pydantic, marked `error`, and can be reset and re-evaluated manually. This still burns API credits — we must accept a small failure rate as operational cost.

### 3. Dashboard Duplication
**Truth:** The backend provides perfect, deterministic scores and buckets via the Supabase views.
**Limitation:** The dashboard must not duplicate the scoring logic in the UI frontend. Doing so guarantees that the frontend and backend will eventually drift out of sync. Always trust the views.

### 4. Human Review is Still Required
**Truth:** The ATS Engine is an aggressive pre-filter, not an autonomous hiring manager.
**Limitation:** Even if a job is marked `QUALIFIED`, human review is still needed for final job-apply decisions. Do not set up an autonomous "apply to all qualified jobs" script yet.

### 5. Security
**Truth:** The `SUPABASE_SERVICE_ROLE_KEY` bypasses all Row Level Security (RLS).
**Limitation:** This key must **never** be committed to the repository, baked into a Docker image, or exposed in the frontend dashboard. The backend needs it to do its heavy lifting; the frontend should rely on anon keys + RLS policies.

### 6. ATS Scoring Is Calibrated for Technical IC Roles Only
**Truth:** The Python scoring formula hardcodes `tech_stack * 0.45` with no neutralization rule, and `practical` mode requires `tech_stack_score >= 70` as a mandatory gate for QUALIFIED.
**Limitation:** The system correctly evaluates Software Engineers, Data/ML Engineers, DevOps, and Architect roles. For non-technical roles (Business Analyst, Product Manager, Consultant, Program Manager), qualified candidates will be systematically under-scored — stuck at AMBIGUOUS or wrongly DISQUALIFIED — because tech stack gets 45% of the score unconditionally.
**Current scope:** The SRS `profile.yaml` targets Software/Backend/Full Stack Engineers, so this is not a bug for the intended user. It becomes a problem if a different user type runs the pipeline against their own profile.
**See:** `FINDINGS.md` — Finding 1 for full role-by-role breakdown and the open question on making weights configurable.

### 7. Doc/Code Weight Discrepancy (Resolved)
**Truth:** `docs/ats-engine.md` previously stated incorrect scoring weights: Tech Stack 55%, Seniority 25%, Domain 10%, Clearance 10%.
**Actual code weights:** Tech Stack 45%, Seniority 30%, Domain 15%, Clearance 10%.
**Status:** `docs/ats-engine.md` and `CLAUDE.md` have been corrected. `FINDINGS.md` — Finding 2 serves as the audit trail.
