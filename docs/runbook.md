# Operation Runbook

This document details the exact commands needed to operate and schedule the OpenClaw ATS engine.

## Required Environment Variables
Ensure your `.env` file in the root of the project contains these EXACT values:

```env
ATS_PROOF_LAYER_ENABLED=true
ATS_DECISION_MODE=practical
ANTHROPIC_MAX_TOKENS=12000
```

---

## LLM Provider Configuration

Set `LLM_PROVIDER` and `LLM_MODEL` (plus the matching API key) in `.env`:

| Provider | `LLM_PROVIDER` value | Key env var | Notes |
|---|---|---|---|
| Anthropic | `anthropic` | `ANTHROPIC_API_KEY` | Default |
| OpenAI | `openai` | `OPENAI_API_KEY` | |
| DeepSeek | `deepseek` | `DEEPSEEK_API_KEY` | |
| Qwen | `qwen` | `QWEN_API_KEY` | Auto-configures DashScope endpoint |
| Groq | `groq` | `GROQ_API_KEY` | Auto-configures Groq's OpenAI-compatible endpoint |
| NVIDIA | `nvidia` | `NVIDIA_API_KEY` | Auto-configures NVIDIA's OpenAI-compatible endpoint |
| Ollama (local) | `ollama` | `OLLAMA_BASE_URL` | No cloud key required |
| Any other | `openai_compatible` | `OPENAI_COMPATIBLE_API_KEY` + `OPENAI_COMPATIBLE_BASE_URL` | Together, OpenRouter, etc. |

Override at runtime without touching `.env`:
```bash
python scripts/openclaw_entrypoint.py --llm-provider groq --llm-model llama-3.3-70b-versatile
```

Validate config without spending tokens:
```bash
python scripts/check_llm_provider.py --dry-run-config
```

---

## One-Time Setup

### Seed the Active Resume
Before the first pipeline run, load your resume into the `resume_versions` table. Place your resume as plain text in `local_resume.txt` at the repo root, then run:
```bash
python scripts/seed_active_resume.py
```
Re-run this any time you update your resume. The script disables all previously active resumes before inserting the new one.

### Register the Cron Job (OpenClaw CLI)
If you're using the OpenClaw scheduler, register the pipeline as a 4-hour recurring job:
```bash
bash scripts/register_openclaw_job_harvest_cron.sh
```
This calls `openclaw cron add --name job-harvest-cycle --every 4h` pointing at `openclaw_job_harvest_entrypoint.sh`, which wraps the Python cycle script with logging and venv validation.

---

## Core Commands

### 1. Full Pipeline Run (The standard daily run)
Fetches jobs, deduplicates, pre-filters, and runs ATS evaluations.
```bash
python scripts/run_openclaw_cycle.py
```
*(If running under WSL, use your `.venv_wsl/bin/python` binary).*

```bash
wsl --cd "/mnt/d/DATA ENGINEER/PROJECTS/job-hunt-agent" .venv_wsl/bin/python scripts/run_openclaw_cycle.py
```

### 2. Verify ATS Proof Layer
Ensures that all valid latest evaluations have matching proof rows in the database, and that failed evaluations did not leak invalid proof rows.
```bash
python scratch/verify_ats_match_proof.py
```

### 3. Dry-Run Recompute (Safe)
Preview how changes to the Python scoring logic or `ATS_DECISION_MODE` would affect existing labeled jobs, without writing to the database.
```bash
python scripts/recompute_ats_decisions.py --gold-only
```

### 4. Apply Recompute (Mutates Database)
Applies the Python scoring logic to all existing valid LLM evaluations, updating the `jobs` and `job_evaluations` tables. (You will be prompted to type "APPLY" to confirm).
```bash
python scripts/recompute_ats_decisions.py --gold-only --apply
```
*(Drop `--gold-only` to apply to the entire database).*

### 5. Run Accuracy Audit
Tests the engine against the human-labeled `ats_gold_labels.csv` dataset and outputs Precision, Recall, Accuracy, and mismatch evidence.
```bash
python scripts/evaluate_ats_accuracy.py
```

### 6. Run Test Suite
```bash
# Python unit tests
pytest tests/unit/ -v

# Dashboard tests
cd dashboard && npx vitest run
```

### 7. Full Health Check Sequence
Run this in order to fully verify backend health after any change:
```bash
pytest -v
python scripts/run_openclaw_cycle.py
python scratch/verify_ats_match_proof.py
python scripts/recompute_ats_decisions.py --gold-only
python scripts/evaluate_ats_accuracy.py
```

---

---

## Scheduling the Pipeline

The entrypoint script is cron-safe and scheduler-agnostic. Pick one option:

### Option A: Linux / macOS Cron
```bash
crontab -e
# Add (runs every 6 hours, appends to log):
0 */6 * * * cd "/path/to/job-hunt-agent" && .venv/bin/python scripts/openclaw_entrypoint.py >> logs/openclaw_cron.log 2>&1
```

### Option B: WSL Cron (Windows + WSL)
```bash
# Note: Team 2 developed on Windows. Adjust path to match your WSL mount.
0 */6 * * * cd "/mnt/d/DATA ENGINEER/PROJECTS/job-hunt-agent" && .venv_wsl/bin/python scripts/openclaw_entrypoint.py >> logs/openclaw_cron.log 2>&1
```

### Option C: Windows Task Scheduler
1. Create a Basic Task → Repeat every X hours
2. Action: Start a Program
3. Program: `wsl.exe`
4. Arguments: `--cd "/mnt/d/DATA ENGINEER/PROJECTS/job-hunt-agent" .venv_wsl/bin/python scripts/openclaw_entrypoint.py`

### Verifying a run completed
When the entrypoint runs, stdout will show:
```
=== OpenClaw Agent Triggered Job Hunt Cycle ===
=== Starting OpenClaw Orchestrator ===
[1] Fetching jobs...
[2] Deduplicating...
[3] Inserting new jobs...
[4] Running prefilter...
[5] Running evaluation...
[6] Running verification gate...
[7] Exporting & Notifying...

=== OpenClaw Orchestration Summary ===
Fetched              : X
Duplicates           : Y
Inserted             : Z
...
```

---

## Troubleshooting Guide

### What to do if JSON parsing or schema validation fails?
The backend catches this automatically for common patterns (nested JSON groupings, match_strength strings in boolean fields). For failures it cannot recover from, the job is marked `agent_status = 'error'` and a failed row is inserted into `job_evaluations` with `reasoning_summary` starting with `"Failed (..."`. To reset errored jobs for re-evaluation:
```sql
-- Remove failed evaluation rows
DELETE FROM job_evaluations
WHERE job_id IN (SELECT id FROM jobs WHERE agent_status = 'error')
  AND reasoning_summary LIKE 'Failed%';

-- Reset status back to pending
UPDATE jobs SET agent_status = 'pending' WHERE agent_status = 'error';
```
Then re-run the evaluation script — they will be picked up automatically.

### What to do if proof rows are missing?
Run `python scratch/verify_ats_match_proof.py` to identify the mismatched IDs. Check if the evaluation was marked `failed`. Failed evaluations correctly have zero proof rows.

### What to do if no active resume is found?
The orchestrator will abort with a clear error: `No active resume found`. You must go into the `resume_versions` table in Supabase and ensure exactly one row has `is_active = true`.

### What to do if Supabase connection fails?
Check your `.env` for `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY`. Ensure your internet connection is active, or that the Supabase project hasn't been paused due to inactivity.

### What to do if no pending jobs are found?
This is normal if all jobs in the `jobs` table have `agent_status = 'evaluated'` or if no jobs passed the pre-filter stage. You can manually set a job's `agent_status = 'pending'` in Supabase to force a re-evaluation.
