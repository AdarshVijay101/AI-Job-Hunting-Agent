-- Job Harvest Agent — OpenClaw Side
-- Tables: openclaw_agent_runs, job_evaluations
-- View: v_openclaw_ranked_jobs
-- Run this AFTER schema_your_side.sql is set up.
-- Add any additional tables you need below without touching the jobs table.

-- Enums
create type agent_run_type as enum ('scheduled', 'manual', 'reprocess');
create type agent_run_status_type as enum ('started', 'completed', 'failed');

-- OpenClaw agent runs
-- One row per evaluation batch. Used for run-level observability.
create table openclaw_agent_runs (
    id                  uuid primary key default gen_random_uuid(),
    run_type            agent_run_type not null default 'scheduled',
    model_name          text,
    resume_id           uuid references resume_versions(id) on delete set null,
    status              agent_run_status_type not null default 'started',
    input_count         integer not null default 0,
    evaluated_count     integer not null default 0,
    qualified_count     integer not null default 0,
    ambiguous_count     integer not null default 0,
    disqualified_count  integer not null default 0,
    error_count         integer not null default 0,
    error_message       text,
    started_at          timestamptz not null default now(),
    completed_at        timestamptz
);

-- Job evaluations
-- One row per job-resume evaluation. is_latest = true marks the current one.
-- Set previous is_latest = false on the same job_id before inserting a new row.
-- After inserting, update jobs: latest_ats_score, final_bucket,
-- latest_evaluated_at, agent_status = 'evaluated'.
create table job_evaluations (
    id                          uuid primary key default gen_random_uuid(),
    job_id                      uuid not null references jobs(id) on delete cascade,
    resume_id                   uuid references resume_versions(id) on delete set null,
    agent_run_id                uuid references openclaw_agent_runs(id) on delete set null,
    model_name                  text,
    ats_score                   numeric(5,2) not null check (ats_score >= 0 and ats_score <= 100),
    decision                    final_bucket_type not null,
    confidence                  numeric(5,2),
    tech_stack_score            numeric(5,2),
    seniority_score             numeric(5,2),
    domain_score                numeric(5,2),
    clearance_score             numeric(5,2),
    overall_fit_score           numeric(5,2),
    matched_required_skills     jsonb default '[]'::jsonb,
    missing_required_skills     jsonb default '[]'::jsonb,
    matched_preferred_skills    jsonb default '[]'::jsonb,
    missing_preferred_skills    jsonb default '[]'::jsonb,
    hard_gate_found             boolean not null default false,
    hard_gate_phrase            text,
    risk_flags                  jsonb default '[]'::jsonb,
    disqualification_reasons    jsonb default '[]'::jsonb,
    reasoning_summary           text,
    recommendation              text,
    top_strengths               jsonb default '[]'::jsonb,
    top_gaps                    jsonb default '[]'::jsonb,
    llm_output                  jsonb default '{}'::jsonb,
    is_latest                   boolean not null default true,
    evaluated_at                timestamptz not null default now()
);

-- Ranked results view: post-evaluation dashboard and notification
create or replace view v_openclaw_ranked_jobs as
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
    and e.is_latest = true
order by
    case e.decision
        when 'QUALIFIED'    then 1
        when 'AMBIGUOUS'    then 2
        when 'DISQUALIFIED' then 3
    end,
    e.ats_score desc,
    e.evaluated_at desc;
