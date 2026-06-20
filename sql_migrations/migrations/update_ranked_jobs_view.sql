-- Add application_stage to v_ranked_jobs.
-- Run after add_application_stage.sql.
-- DROP required because CREATE OR REPLACE cannot reorder existing columns.
drop view if exists v_ranked_jobs cascade;
create view v_ranked_jobs as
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
    j.application_stage,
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
    and e.is_latest = true
order by
    case e.decision
        when 'QUALIFIED'    then 1
        when 'AMBIGUOUS'    then 2
        when 'DISQUALIFIED' then 3
    end,
    e.ats_score desc,
    e.evaluated_at desc;
