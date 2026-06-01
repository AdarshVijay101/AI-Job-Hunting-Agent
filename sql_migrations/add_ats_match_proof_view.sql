-- ATS Verification Layer v1: Requirement-level match proof view.
-- Joins ats_requirement_matches with job_evaluations, jobs, and resume_versions.
-- Additive only. Does not alter existing tables or views.

create or replace view public.v_ats_match_proof as
select
    m.id                        as match_id,
    m.evaluation_id,
    m.job_id,
    m.resume_id,
    r.resume_name,
    r.target_role,
    j.company_name,
    j.job_title,
    j.location,
    j.listing_link,
    j.source,
    e.ats_score,
    e.decision,
    e.confidence,
    e.tech_stack_score,
    e.seniority_score,
    e.domain_score,
    e.clearance_score,
    e.overall_fit_score,
    e.evaluated_at,
    m.requirement_type,
    m.requirement_importance,
    m.requirement_text,
    m.matched,
    m.match_strength,
    m.jd_evidence_quote,
    m.resume_evidence_quote,
    m.score_awarded,
    m.max_score,
    m.explanation,
    m.uncertainty_reason,
    m.created_at                as proof_created_at
from public.ats_requirement_matches m
join public.job_evaluations e
    on e.id = m.evaluation_id
join public.jobs j
    on j.id = m.job_id
join public.resume_versions r
    on r.id = m.resume_id
order by
    e.evaluated_at desc,
    e.ats_score desc,
    case m.requirement_importance
        when 'HARD_GATE'       then 1
        when 'REQUIRED'        then 2
        when 'RESPONSIBILITY'  then 3
        when 'PREFERRED'       then 4
        else 5
    end,
    m.matched desc;
