# Dashboard — Team 2 Integration Plan

## What We're Building

All 5 pages from GUI_PLAN.md are complete. Team 2 shipped three Supabase views but the dashboard hasn't consumed two of them yet. This plan adds:

1. **SQL migration** — one missing view (`v_openclaw_all_evaluated_jobs`)
2. **ATS Evaluation Summary page** — new page reading `v_ats_evaluation_summary`
3. **Proof Drawer component** — per-requirement evidence panel reading `v_ats_match_proof`

---

## Chunk Breakdown

### Chunk A — SQL Migration
**Scope:** Create the missing `v_openclaw_all_evaluated_jobs` view.

- Create `sql_migrations/add_all_evaluated_jobs_view.sql`
- Same join as `v_openclaw_ranked_jobs` but without `is_latest = true` filter — exposes full evaluation history per job
- Run manually in Supabase SQL editor

**Verify:** View appears in Supabase, `select * from v_openclaw_all_evaluated_jobs limit 5` returns rows.

---

### Chunk B — Utility Layer: ATS Summary
**Scope:** Pure data functions + types for the ATS Summary page. No UI yet.

Files:
- `dashboard/lib/utils/ats-summary.ts` — `AtsSummaryRow` interface, `AtsSummaryFilters`, `filterAtsSummaryRows()`, `sortAtsSummaryRows()`
- `dashboard/lib/utils/__tests__/ats-summary.test.ts` — full coverage of filter + sort

**Verify:** `npx vitest run` stays green, new tests pass.

---

### Chunk C — Utility Layer: Proof Drawer
**Scope:** Pure data functions + types for the Proof Drawer. No UI yet.

Files:
- `dashboard/lib/utils/proof.ts` — `ProofRow` interface, `ProofFilters`, `filterProofRows()`, `sortProofRows()`, `getProofRowColor()`
- `dashboard/lib/utils/__tests__/proof.test.ts` — filter toggling, sort order (HARD_GATE first), color classification for all 5 strength values × matched/unmatched

**Verify:** `npx vitest run` stays green, new tests pass.

---

### Chunk D — ATS Summary Page
**Scope:** New page + table component. No Proof Drawer wired yet — clicking a row just console.logs the evaluation_id.

Files:
- `dashboard/app/ats-summary/page.tsx` — server component, fetches `v_ats_evaluation_summary`
- `dashboard/components/ats-summary/AtsSummaryTable.tsx` — client component with filter toolbar + table
- `dashboard/components/layout/Sidebar.tsx` — add "ATS Summary" nav item (5th item, before Analytics)

Columns: Company · Role · Resume · Score · Decision (Badge) · Proof Rows · Matched · Missing · Hard Gate Failed (red if > 0) · Evaluated

Filter toolbar: Company/Role search · Decision dropdown · Date range · Clear

**Verify:** Dev server shows ATS Summary in sidebar, page loads with data, filters work, sorting works.

---

### Chunk E — Proof Drawer Component
**Scope:** Build the drawer UI in isolation. Wire it into ATS Summary page.

Files:
- `dashboard/components/proof/ProofDrawer.tsx` — client component, fetches `v_ats_match_proof` on-demand via browser Supabase client when `evaluationId` prop is set

Drawer layout:
- Header: `resume_name` · `job_title @ company_name` · score + decision badge
- Filter bar: Matched toggle (All / Matched / Unmatched) · Importance filter · Type filter
- Requirement rows sorted HARD_GATE → REQUIRED → RESPONSIBILITY → PREFERRED
- Row border colors: green (EXACT/STRONG) · yellow (PARTIAL/WEAK) · red (NONE or failed HARD_GATE)
- Each row shows: requirement_text · match_strength chip · score_awarded/max_score · jd_evidence_quote · resume_evidence_quote · explanation · uncertainty_reason (if set)

Wire into Chunk D: clicking a row in `AtsSummaryTable` opens ProofDrawer with the row's `evaluation_id`.

**Verify:** Click a row on ATS Summary → drawer slides open → proof rows load → filters work → color coding correct.

---

### Chunk F — Wire Proof Drawer into Approved Jobs
**Scope:** Add a "View Proof" button to the existing Approved Jobs slide panel. Reuses `ProofDrawer` from Chunk E.

Files:
- `dashboard/components/approved/ApprovedTable.tsx` — add "View Proof" button in the slide panel footer; clicking it opens `ProofDrawer` with the current job's `evaluation_id`

**Verify:** Open a job in Approved Jobs → slide panel shows "View Proof" button → clicking it opens the proof drawer alongside.

---

## Column Reference

### `v_ats_evaluation_summary` (ATS Summary page)
`evaluation_id`, `job_id`, `resume_id`, `resume_name`, `target_role`, `company_name`, `job_title`, `location`, `listing_link`, `source`, `ats_score`, `decision`, `confidence`, `tech_stack_score`, `seniority_score`, `domain_score`, `clearance_score`, `overall_fit_score`, `latest_ats_score`, `final_bucket`, `evaluated_at`, `proof_rows`, `matched_rows`, `missing_rows`, `hard_gate_rows`, `hard_gate_failed_rows`, `required_rows`, `required_matched_rows`, `preferred_rows`, `preferred_matched_rows`

### `v_ats_match_proof` (Proof Drawer)
`match_id`, `evaluation_id`, `job_id`, `resume_id`, `resume_name`, `target_role`, `company_name`, `job_title`, `location`, `listing_link`, `source`, `ats_score`, `decision`, `confidence`, `tech_stack_score`, `seniority_score`, `domain_score`, `clearance_score`, `overall_fit_score`, `evaluated_at`, `requirement_type`, `requirement_importance`, `requirement_text`, `matched`, `match_strength`, `jd_evidence_quote`, `resume_evidence_quote`, `score_awarded`, `max_score`, `explanation`, `uncertainty_reason`, `proof_created_at`

---

## Execution Order

```
Chunk A (SQL)  →  Chunk B (utils ats-summary)  →  Chunk C (utils proof)
                                                          ↓
                                                  Chunk D (ATS Summary page)
                                                          ↓
                                                  Chunk E (Proof Drawer + wire into D)
                                                          ↓
                                                  Chunk F (Wire into Approved Jobs)
```

B and C can be done in parallel. Everything else is sequential.
