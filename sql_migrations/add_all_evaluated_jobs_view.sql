-- Full evaluation history view — all evaluations per job, not just latest.
-- Used by the "All Evaluated Jobs" dashboard page.
-- Run AFTER schema_openclaw_processing.sql.
--
-- NOTE: This view was already created by Team 2 and exists in production.
-- Identical column set to v_openclaw_ranked_jobs; the only difference is the
-- absence of the `e.is_latest = true` join filter, so all historical
-- re-evaluations are included.

create or replace view v_openclaw_all_evaluated_jobs as
select
    j.id                        as job_id,
    j.source,
    j.company_name,
    j.job_title,
    j.location,
    j.listing_link,
    j.posted_at,
    j.final_bucket,
    j.latest_ats_score,
    j.latest_evaluated_at,
    j.is_bookmarked,
    j.notes,
    e.id                        as evaluation_id,
    e.ats_score,
    e.decision,
    e.confidence,
    e.tech_stack_score,
    e.seniority_score,
    e.domain_score,
    e.clearance_score,
    e.overall_fit_score,
    e.reasoning_summary,
    e.recommendation,
    e.top_strengths,
    e.top_gaps,
    e.matched_required_skills,
    e.missing_required_skills,
    e.hard_gate_found,
    e.risk_flags,
    e.evaluated_at
from jobs j
join job_evaluations e
    on e.job_id = j.id
order by
    e.evaluated_at desc,
    e.ats_score desc;
