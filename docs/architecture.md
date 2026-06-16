# System Architecture

The OpenClaw ATS Engine is a pipeline that processes raw job descriptions from ATS systems, compares them against a candidate's resume, and produces a definitive compatibility decision backed by proof.

## Architecture Flow

```text
[ Scheduler / Manual Command ]
             │
             ▼
[ scripts/run_openclaw_cycle.py ]
             │
             ▼
[ src/orchestration/openclaw_orchestrator.py ]
             │
             ├── 1. Fetch (Apify)
             ├── 2. Deduplicate
             ├── 3. Insert (to Supabase jobs table)
             ├── 4. Pre-filter (discard obvious mismatches)
             │
             ├── 5. Async LLM Evidence Extraction
             │      (Jobs fire concurrently via asyncio.gather + Semaphore)
             │      (Each job: provider LLM call → raw JSON response)
             │
             ├── 6. JSON Normalisation + Pydantic Validation
             │      (flatten_llm_json lifts nested sections to top level)
             │      (Pydantic guards against remaining schema violations)
             │
             ├── 7. Python ATS Scoring
             │      (Deterministic rules applying ATS_DECISION_MODE)
             │
             ├── 8. Supabase Save
             │      (Updates jobs, creates job_evaluations row)
             │
             ├── 9. ATS Proof Rows Generation
             │      (Inserts to ats_requirement_matches)
             │
             ├── 10. Verification / Recompute
             │      (Optional dry-runs or database updates)
             │
             └── 11. CSV Export / Notifications
```

## Layer Responsibilities

### OpenClaw Orchestrator (Conductor)
The orchestrator natively manages the full lifecycle of a job posting. It replaced the legacy CLI subprocess wrapper to provide in-memory state management and reliable error handling across all stages.

### Python Functions (Deterministic Workers)
All actual scoring logic has been ripped out of the LLM prompt and placed into deterministic Python functions (`src/contracts/job_evaluation_contract.py`). This guarantees that scores behave exactly the same way every time for a given set of extracted evidence.

### LLM (Evidence Extractor Only)
Claude is no longer trusted to generate scores or buckets. It is strictly used as an NLP engine to read the Job Description, read the Resume, and output structured JSON detailing exactly which requirements were met or missed, along with exact evidence quotes.

### Pydantic (Schema Guardrail)
`LLMEvaluationResponse` is a Pydantic model that rigidly validates the LLM's JSON. If the LLM hallucinates a field or provides the wrong data type, Pydantic throws an exception, and the evaluation is safely logged as a failure (preventing dashboard corruption).

### Python Scoring (Final Source of Truth)
The Python engine takes the validated JSON, applies the `ATS_DECISION_MODE` logic, computes the numerical ATS score, assigns a final bucket (`QUALIFIED`, `AMBIGUOUS`, `DISQUALIFIED`), and decides if a true Hard Gate was failed. 

### Supabase (Persistent State)
PostgreSQL via Supabase acts as the final storage layer. It maintains relational integrity between the job, the resume version, the evaluation metadata, and the granular proof rows.

### Views (Dashboard Contract)
The Supabase views (`v_openclaw_ranked_jobs`, `v_ats_evaluation_summary`, `v_ats_match_proof`) are read-only projection layers. They pre-join all necessary tables so the dashboard frontend can remain completely unaware of backend complexities.
