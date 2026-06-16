-- Add application_stage and notes to v_ats_evaluation_summary.
-- Run after add_application_stage.sql.
-- DROP required because CREATE OR REPLACE cannot reorder existing columns.
drop view if exists public.v_ats_evaluation_summary cascade;
create view public.v_ats_evaluation_summary as
select
    e.id                        as evaluation_id,
    e.job_id,
    e.resume_id,
    r.resume_name,
    r.target_role,
    j.company_name,
    j.job_title,
    j.location,
    j.listing_link,
    j.source,
    j.application_stage,
    j.notes,
    e.model_name,
    e.ats_score,
    e.decision,
    e.confidence,
    e.tech_stack_score,
    e.seniority_score,
    e.domain_score,
    e.clearance_score,
    e.overall_fit_score,
    j.latest_ats_score,
    j.final_bucket,
    e.evaluated_at,
    coalesce(count(m.id), 0)                                                              as proof_rows,
    coalesce(count(m.id) filter (where m.matched = true), 0)                              as matched_rows,
    coalesce(count(m.id) filter (where m.matched = false), 0)                             as missing_rows,
    coalesce(count(m.id) filter (where m.requirement_importance = 'HARD_GATE'), 0)        as hard_gate_rows,
    coalesce(count(m.id) filter (where m.requirement_importance = 'HARD_GATE' and m.matched = false), 0) as hard_gate_failed_rows,
    coalesce(count(m.id) filter (where m.requirement_importance = 'REQUIRED'), 0)         as required_rows,
    coalesce(count(m.id) filter (where m.requirement_importance = 'REQUIRED' and m.matched = true), 0)   as required_matched_rows,
    coalesce(count(m.id) filter (where m.requirement_importance = 'PREFERRED'), 0)        as preferred_rows,
    coalesce(count(m.id) filter (where m.requirement_importance = 'PREFERRED' and m.matched = true), 0)  as preferred_matched_rows
from public.job_evaluations e
join public.jobs j
    on j.id = e.job_id
left join public.resume_versions r
    on r.id = e.resume_id
left join public.ats_requirement_matches m
    on m.evaluation_id = e.id
where e.is_latest = true
group by
    e.id, e.job_id, e.resume_id,
    r.resume_name, r.target_role,
    j.company_name, j.job_title, j.location, j.listing_link, j.source,
    j.application_stage, j.notes,
    e.model_name,
    e.ats_score, e.decision, e.confidence,
    e.tech_stack_score, e.seniority_score, e.domain_score, e.clearance_score,
    e.overall_fit_score,
    j.latest_ats_score, j.final_bucket,
    e.evaluated_at
order by
    e.evaluated_at desc,
    e.ats_score desc;
