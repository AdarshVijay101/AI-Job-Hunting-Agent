# Known Truths and Limitations

This document serves as an honest assessment of the system's current state, what works, and what still needs attention before full production deployment.

## What is Working Perfectly
* **Backend Stability**: The core architecture is fundamentally sound. Data moves reliably from Apify to Supabase to Claude and back.
* **Testing**: 130 automated tests are currently passing, covering everything from HTML stripping to edge cases in Python scoring modes.
* **Accuracy Baseline**: Our initial 5-label smoke test has improved from 60% to 80% exact accuracy. More importantly, our binary qualified precision and recall have both hit 100% on this small sample, meaning the engine correctly identified all qualified candidates without throwing false positives.
* **Recompute Utility**: We successfully decoupled ATS scoring from the LLM. If we need to adjust scoring thresholds, we can do it instantly locally via the recompute utility without spending a single dollar on new Anthropic API calls.
* **Separation of Concerns**: The backend handles all complex logic. The dashboard is entirely separated and insulated via read-only SQL views.

## Known Limitations (Do Not Ignore)

### 1. Data Size for Calibration
**Truth:** 5 labeled jobs is a smoke test, not a statistical guarantee.
**Limitation:** We cannot claim "production-grade accuracy" until we have labeled 20–50 jobs in `data/ats_gold_labels.csv` and run a full calibration cycle. The system currently leans conservative (practical mode) to protect the user from wasting time on bad applications, but we need more data to ensure we aren't being *too* strict on edge cases.

### 2. LLM Hallucinations / Schema Failures
**Truth:** The configured LLM provider/model is powerful, but it is still an LLM.
**Limitation:** The LLM will occasionally output malformed JSON or hallucinate a field. The backend is designed to catch this via Pydantic, mark the evaluation as `failed`, and ignore the corrupted data. However, this still burns API credits. We must accept this small failure rate as an operational cost.

### 3. Dashboard Duplication
**Truth:** The backend provides perfect, deterministic scores and buckets via the Supabase views.
**Limitation:** Bhargav **must not** attempt to duplicate the scoring logic in the UI frontend. Doing so guarantees that the frontend and backend will eventually drift out of sync. Always trust the views.

### 4. Human Review is Still Required
**Truth:** The ATS Engine is an aggressive pre-filter, not an autonomous hiring manager.
**Limitation:** Even if a job is marked `QUALIFIED`, human review is still needed for final job-apply decisions. Do not set up an autonomous "apply to all qualified jobs" script yet.

### 5. Security
**Truth:** The `SUPABASE_SERVICE_ROLE_KEY` bypasses all Row Level Security (RLS).
**Limitation:** This key must **never** be committed to the repository, baked into a Docker image, or exposed in the frontend dashboard. The backend needs it to do its heavy lifting, but the frontend should rely on anon keys + RLS policies (handled in Bhargav's scope).
