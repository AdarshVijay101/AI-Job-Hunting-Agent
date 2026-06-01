# ATS Verification Layer — Dashboard Handoff

> **Author:** OpenClaw Backend Team  
> **For:** Bhargav (Docker Dashboard Owner)  
> **Date:** 2026-05-31  

## A. Purpose

The ATS Verification Layer moves the dashboard from a **black-box ATS score** to a **proof-based ATS verification system**.

Every evaluated job now has requirement-by-requirement evidence showing:
- Which JD requirements were extracted
- Which requirements matched the candidate's resume
- Which requirements were missing
- Exact JD evidence quotes
- Exact resume evidence quotes
- Match strength and points awarded
- Final Python-computed ATS score and decision

This is grounded in research ("The Signals That Matter: Resumes, Cover Letters, and Success on the Job Search") which found that verifiable skills, achievements, and evidence predict job-search success better than polished writing alone.

## B. New Table

### `public.ats_requirement_matches`

| Column | Type | Description |
|--------|------|-------------|
| `id` | uuid PK | Auto-generated |
| `evaluation_id` | uuid FK | Links to `job_evaluations.id` |
| `job_id` | uuid FK | Links to `jobs.id` |
| `resume_id` | uuid FK | Links to `resume_versions.id` |
| `requirement_type` | text | Category: SKILL, TOOL, EXPERIENCE, RESPONSIBILITY, DOMAIN, CLEARANCE, LOCATION, AUTHORIZATION, EDUCATION, CERTIFICATION, OTHER |
| `requirement_text` | text | The actual JD requirement (e.g., "Python 3+ experience") |
| `requirement_importance` | text | Priority: HARD_GATE, REQUIRED, RESPONSIBILITY, PREFERRED |
| `matched` | boolean | Whether the candidate meets this requirement |
| `match_strength` | text | EXACT, STRONG, PARTIAL, WEAK, NONE |
| `jd_evidence_quote` | text | Direct quote from the JD |
| `resume_evidence_quote` | text | Direct quote from the resume |
| `score_awarded` | numeric(5,2) | Python-computed points awarded |
| `max_score` | numeric(5,2) | Python-computed max possible points |
| `explanation` | text | Why this match strength was chosen |
| `uncertainty_reason` | text | If match is uncertain, why |
| `created_at` | timestamptz | Auto-generated |

## C. Views

### New Views (created by this feature)

| View | Purpose |
|------|---------|
| `public.v_ats_match_proof` | Joins requirement matches with evaluations, jobs, and resumes. One row per requirement per evaluation. |
| `public.v_ats_evaluation_summary` | One row per latest evaluation with aggregate proof counts (matched, missing, hard gate failures). |

### Existing Views (unchanged)

| View | Purpose |
|------|---------|
| `public.v_openclaw_ranked_jobs` | Only QUALIFIED and AMBIGUOUS jobs. Used by "Approved Jobs" page. |
| `public.v_openclaw_all_evaluated_jobs` | All decisions including DISQUALIFIED. Used by "All Evaluated Jobs" page. |

## D. Recommended Dashboard Pages

### Page 1: Approved Jobs
- **Source:** `v_openclaw_ranked_jobs`
- **Purpose:** Only QUALIFIED and AMBIGUOUS jobs
- **Status:** Already exists

### Page 2: All Evaluated Jobs
- **Source:** `v_openclaw_all_evaluated_jobs`
- **Purpose:** All decisions, including DISQUALIFIED
- **Status:** Already exists

### Page 3: ATS Evaluation Summary (NEW)
- **Source:** `v_ats_evaluation_summary`
- **Columns to display:**

| Column | Description |
|--------|-------------|
| `company_name` | Company |
| `job_title` | Job title |
| `resume_name` | Which resume was scored |
| `ats_score` | Python-computed ATS score |
| `decision` | QUALIFIED / AMBIGUOUS / DISQUALIFIED |
| `confidence` | Overall confidence |
| `proof_rows` | Total requirement proof rows |
| `matched_rows` | Requirements met |
| `missing_rows` | Requirements missing |
| `hard_gate_failed_rows` | Hard gate failures |
| `evaluated_at` | When evaluated |

### Page 4: Match Proof Detail (NEW)
- **Source:** `v_ats_match_proof`
- **Triggered by:** Clicking a job row on Page 3
- **Columns to display:**

| Column | Description |
|--------|-------------|
| `requirement_importance` | HARD_GATE / REQUIRED / RESPONSIBILITY / PREFERRED |
| `requirement_text` | The actual requirement |
| `matched` | Met or not met |
| `match_strength` | EXACT / STRONG / PARTIAL / WEAK / NONE |
| `jd_evidence_quote` | JD source text |
| `resume_evidence_quote` | Resume source text |
| `score_awarded` | Points awarded |
| `max_score` | Max possible points |
| `explanation` | Why this match strength |
| `uncertainty_reason` | If uncertain, why |

## E. UI Behavior Recommendations

### Color Coding
- **Green:** EXACT or STRONG match
- **Yellow:** PARTIAL or WEAK match
- **Red:** NONE or hard gate failure

### Interactions
- Click a job row → open proof drawer/modal showing all requirement matches
- Show `resume_name` prominently so users know which resume was scored
- Add filters for: `decision`, `requirement_importance`, `matched`, `match_strength`
- Add "Missing Requirements" view by filtering `matched = false`
- Add "Hard Gates" view by filtering `requirement_importance = 'HARD_GATE'`

## F. Example Dashboard Queries

### Count proof rows per evaluation
```sql
select evaluation_id, count(*) as proof_rows
from public.ats_requirement_matches
group by evaluation_id
order by proof_rows desc;
```

### Show missing required skills
```sql
select *
from public.v_ats_match_proof
where requirement_importance = 'REQUIRED'
  and matched = false
order by evaluated_at desc;
```

### Show hard gate failures
```sql
select *
from public.v_ats_match_proof
where requirement_importance = 'HARD_GATE'
  and matched = false
order by evaluated_at desc;
```

### Show top matched requirements
```sql
select *
from public.v_ats_match_proof
where matched = true
  and match_strength in ('EXACT', 'STRONG')
order by score_awarded desc
limit 20;
```

### Show all proof rows for one evaluation
```sql
select *
from public.v_ats_match_proof
where evaluation_id = '<uuid>'
order by
    case requirement_importance
        when 'HARD_GATE'      then 1
        when 'REQUIRED'       then 2
        when 'RESPONSIBILITY' then 3
        when 'PREFERRED'      then 4
    end;
```

### Summary counts for a specific job
```sql
select *
from public.v_ats_evaluation_summary
where job_id = '<uuid>';
```

## G. Docker Note

> **Bhargav owns all Docker dashboard changes.**
>
> This backend task only creates:
> - 1 new table (`ats_requirement_matches`)
> - 2 new views (`v_ats_match_proof`, `v_ats_evaluation_summary`)
>
> Bhargav must update the React dashboard and publish a new Docker image to add the ATS Proof pages.
>
> The existing "Approved Jobs" and "All Evaluated Jobs" pages are **not affected** by this change.
