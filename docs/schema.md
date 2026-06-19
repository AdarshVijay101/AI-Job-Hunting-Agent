# Supabase Schema and Dashboard Contract

This document provides the exact introspected schema for the tables and views the backend uses and the dashboard consumes. **Dashboard development should exclusively rely on the Views.**

## Relationship Map
* `jobs.id` → `job_evaluations.job_id`
* `job_evaluations.id` → `ats_requirement_matches.evaluation_id`
* `resume_versions.id` → `job_evaluations.resume_id`
* `resume_versions.id` → `ats_requirement_matches.resume_id`

---

## 1. Core Tables (Backend Maintained)

### Table: `jobs`
**Purpose**: Stores the raw job listings from ATS platforms.

| Column Name | Type | Nullable | Meaning / Usage |
| :--- | :--- | :--- | :--- |
| `id` | `uuid` | No (PK) | Primary Key. |
| `job_id` | `text` | Yes | Original ID from the source ATS. |
| `source` | `text` | Yes | e.g. 'workday', 'greenhouse'. |
| `company_name` | `text` | No | - |
| `job_title` | `text` | No | - |
| `listing_link` | `text` | Yes (Unique) | URL to the job. |
| `location` | `text` | Yes | - |
| `posted_at` | `text` | Yes | Original posted date string. |
| `jd` | `text` | Yes | Cleaned, plain-text job description. |
| `prefilter_decision` | `enum` | No | 'not_run', 'pass', 'ambiguous', 'discard', 'error'. |
| `prefilter_reasons` | `jsonb` | Yes | - |
| `disqualifier_flags` | `jsonb` | Yes | - |
| `agent_status` | `enum` | No | 'not_ready', 'pending', 'in_progress', 'evaluated', etc. |
| `final_bucket` | `enum` | Yes | The final ATS decision (QUALIFIED, AMBIGUOUS, DISQUALIFIED). |
| `latest_ats_score` | `numeric(5,2)`| Yes | The latest numerical Python-computed score. |
| `latest_evaluated_at`| `timestamptz` | Yes | - |
| `is_bookmarked` | `boolean` | No | User-editable bookmark flag. |
| `notes` | `text` | Yes | User-editable notes. |
| `application_stage` | `text` | No | CRM stage. Values: `saved` (default), `applied`, `interviewing`, `offered`, `rejected`, `withdrawn`, `not_applied`. Editable from dashboard. |

### Table: `job_evaluations`
**Purpose**: Stores the LLM execution metadata, parsing status, and Python-computed scores.

| Column Name | Type | Nullable | Meaning / Usage |
| :--- | :--- | :--- | :--- |
| `id` | `uuid` | No (PK) | Primary Key. |
| `job_id` | `uuid` | No (FK) | References `jobs.id`. |
| `resume_id` | `uuid` | Yes (FK)| References `resume_versions.id`. |
| `is_latest` | `boolean` | No | True if this is the active evaluation for the job. |
| `parse_status` | `text` | Yes | 'valid' or 'failed'. |
| `computed_ats_score`| `numeric(5,2)`| Yes | Python-calculated score. Source of truth. |
| `final_bucket` | `text` | Yes | Source of truth for QUALIFIED/AMBIGUOUS/DISQUALIFIED. |
| `hard_disqualifier` | `boolean` | Yes | True if a verified hard gate was failed. |
| `reasoning_summary` | `text` | Yes | LLM explanation or 'Failed...' on JSON error. |
| `evaluated_at` | `timestamptz` | No | - |

*(Note: Contains many other debugging columns like `raw_llm_response`, `parsed_llm_json`, `llm_claimed_ats_score`, but the dashboard should not rely on them.)*

### Table: `ats_requirement_matches`
**Purpose**: Stores the granular, requirement-by-requirement proof extracted by the LLM.

| Column Name | Type | Nullable | Meaning / Usage |
| :--- | :--- | :--- | :--- |
| `id` | `uuid` | No (PK) | Primary Key. |
| `evaluation_id` | `uuid` | No (FK) | References `job_evaluations.id`. |
| `job_id` | `uuid` | No (FK) | References `jobs.id`. |
| `resume_id` | `uuid` | No (FK) | References `resume_versions.id`. |
| `requirement_type` | `text` | No | E.g. 'tech_stack', 'seniority'. |
| `requirement_text` | `text` | No | The specific skill/requirement. |
| `requirement_importance`| `text` | No | 'HARD_GATE', 'REQUIRED', 'PREFERRED', 'RESPONSIBILITY'. |
| `matched` | `boolean` | No | Did the candidate match this? |
| `match_strength` | `text` | No | 'EXACT', 'STRONG', 'PARTIAL', 'WEAK', 'NONE'. |
| `jd_evidence_quote` | `text` | Yes | Direct quote from the job description. |
| `resume_evidence_quote`| `text` | Yes | Direct quote from the resume. |
| `score_awarded` | `numeric` | Yes | Points given. |
| `max_score` | `numeric` | Yes | Total points possible for this requirement. |
| `explanation` | `text` | Yes | LLM's explanation of the match logic. |

### Table: `resume_versions`
**Purpose**: Stores the resumes used for evaluations.

| Column Name | Type | Nullable | Meaning / Usage |
| :--- | :--- | :--- | :--- |
| `id` | `uuid` | No (PK) | Primary Key. |
| `resume_name` | `text` | Yes | E.g. "Software Engineer 2026.pdf" |
| `target_role` | `text` | Yes | - |
| `resume_text` | `text` | No | Raw text passed to LLM. |
| `is_active` | `boolean` | No | - |

---

## 2. Views (Dashboard Contract)

### View: `v_ranked_jobs`
**Purpose**: Main feed for approved/evaluated jobs. Joins `jobs` and latest `job_evaluations`.

Columns: `job_id`, `source`, `company_name`, `job_title`, `location`, `listing_link`, `posted_at`, `final_bucket`, `latest_ats_score`, `latest_evaluated_at`, `is_bookmarked`, `notes`, `application_stage`, `evaluation_id`, `ats_score`, `decision`, `confidence`, `tech_stack_score`, `seniority_score`, `domain_score`, `clearance_score`, `overall_fit_score`, `reasoning_summary`, `recommendation`, `top_strengths`, `top_gaps`, `matched_required_skills`, `missing_required_skills`, `hard_gate_found`, `risk_flags`, `evaluated_at`.

### View: `v_all_evaluated_jobs`
**Purpose**: Same as above, but includes jobs that were manually evaluated or re-evaluated, providing a full history view if needed. (Structure mirrors `v_ranked_jobs`).

### View: `v_ats_evaluation_summary`
**Purpose**: High-level summary of the latest evaluations with aggregated proof counts. Use this for the ATS overview page.

Columns: `evaluation_id`, `job_id`, `resume_id`, `resume_name`, `target_role`, `company_name`, `job_title`, `location`, `listing_link`, `source`, `application_stage`, `notes`, `model_name`, `ats_score`, `decision`, `confidence`, `tech_stack_score`, `seniority_score`, `domain_score`, `clearance_score`, `overall_fit_score`, `latest_ats_score`, `final_bucket`, `evaluated_at`, `proof_rows`, `matched_rows`, `missing_rows`, `hard_gate_rows`, `hard_gate_failed_rows`, `required_rows`, `required_matched_rows`, `preferred_rows`, `preferred_matched_rows`.

### View: `v_ats_match_proof`
**Purpose**: Detailed, granular proof rows for the Proof Drawer. One row per requirement per evaluation.

Columns: `match_id`, `evaluation_id`, `job_id`, `resume_id`, `resume_name`, `target_role`, `company_name`, `job_title`, `location`, `listing_link`, `source`, `ats_score`, `decision`, `confidence`, `tech_stack_score`, `seniority_score`, `domain_score`, `clearance_score`, `overall_fit_score`, `evaluated_at`, `requirement_type`, `requirement_importance`, `requirement_text`, `matched`, `match_strength`, `jd_evidence_quote`, `resume_evidence_quote`, `score_awarded`, `max_score`, `explanation`, `uncertainty_reason`, `proof_created_at`.
