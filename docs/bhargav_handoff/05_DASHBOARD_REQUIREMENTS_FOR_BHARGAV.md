# Dashboard Requirements for Bhargav

This document specifies how the frontend dashboard should be built to consume the backend data correctly. 

## Core Principle
**Do not compute ATS scores or make final qualification decisions in the dashboard.** The backend Python scoring engine handles all of this. Your dashboard must purely act as a read-only presentation layer (except for user-editable fields like bookmarks/notes).

---

## 1. Approved Jobs Page
**Source View**: `v_openclaw_ranked_jobs`

**Purpose**: The primary feed for the user to review jobs they should apply to.
**Filter**: Only show rows where `final_bucket` IN ('QUALIFIED', 'AMBIGUOUS'). Do NOT show 'DISQUALIFIED'.

**Recommended Columns to Display**:
* `company_name`
* `job_title`
* `location`
* `latest_ats_score` (or `ats_score`)
* `final_bucket` (or `decision`)
* `latest_evaluated_at` (or `evaluated_at`)
* `listing_link` (clickable out-link)
* `is_bookmarked` (checkbox)
* `notes` (text input)

---

## 2. All Evaluated Jobs Page
**Source View**: `v_openclaw_all_evaluated_jobs`

**Purpose**: The historical log of every job the engine looked at.
**Filter**: None. Show QUALIFIED, AMBIGUOUS, and DISQUALIFIED.

---

## 3. ATS Evaluation Summary Page
**Source View**: `v_ats_evaluation_summary`

**Purpose**: High-level table showing the counts of proofs found by the engine. One row per latest evaluation.

**Recommended Columns to Display**:
* `evaluation_id`
* `job_id`
* `resume_name` (Crucial: Shows the user *which* resume was used for this score)
* `company_name`
* `job_title`
* `ats_score`
* `decision`
* `proof_rows` (Total rows extracted)
* `matched_rows` (Count of positive matches)
* `missing_rows` (Count of negative matches)
* `hard_gate_rows` (Total hard gates checked)
* `hard_gate_failed_rows` (Count of failed true hard gates)
* `evaluated_at`

---

## 4. Requirement Proof Drawer
**Source View**: `v_ats_match_proof`

**Purpose**: The most important UI element. When a user clicks a job, open a drawer/modal showing the exact line-by-line evidence of why they got their score.

**Recommended Columns to Display**:
* `requirement_importance` (HARD_GATE, REQUIRED, PREFERRED)
* `requirement_type` (tech_stack, domain, clearance, seniority)
* `requirement_text` (The skill required)
* `matched` (Boolean)
* `match_strength` (EXACT, STRONG, PARTIAL, WEAK, NONE)
* `score_awarded` / `max_score` (e.g. "5.0 / 5.0")
* `jd_evidence_quote` (What the JD said)
* `resume_evidence_quote` (What the resume said)
* `explanation` (The LLM's logic for the match)
* `uncertainty_reason` (If the LLM was confused)

### UI Recommendations for the Proof Drawer:
* **Color Coding**:
  * Green: `match_strength` = EXACT or STRONG
  * Yellow: `match_strength` = PARTIAL or WEAK
  * Red: `match_strength` = NONE or `matched` = False (especially if `requirement_importance` = HARD_GATE)
* **Filters/Toggles**: Allow the user to filter the drawer by `matched` (Yes/No), `requirement_importance`, and `requirement_type`.
* **Context**: Always display the `resume_name` prominently at the top of the drawer so the user knows context.

---

## Dynamic Update Guidance
* The dashboard should poll or refresh Supabase views on load.
* It should **not** write to scoring fields under any circumstances.
* User-editable fields are isolated to safe columns like `is_bookmarked` and `notes` on the `jobs` table.
* When the OpenClaw orchestrator runs in the background, it will update Supabase automatically. The dashboard just needs to re-fetch the views.
