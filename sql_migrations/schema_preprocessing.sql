-- Job Harvest Agent — Your Side
-- Tables: jobs, resume_versions
-- View: v_pending_jobs (handoff to evaluation pipeline)
-- Run this in Supabase SQL editor first.

-- Enums
create type prefilter_decision_type as enum ('not_run', 'pass', 'ambiguous', 'discard', 'error');
create type agent_status_type as enum ('not_ready', 'pending', 'in_progress', 'evaluated', 'skipped', 'error');
create type final_bucket_type as enum ('QUALIFIED', 'AMBIGUOUS', 'DISQUALIFIED');

-- Jobs
create table jobs (
    id                      uuid primary key default gen_random_uuid(),
    job_id                  text,
    source                  text,                       -- ATS system: 'workday', 'greenhouse', 'lever', 'ashby'
    company_name            text not null,
    job_title               text not null,
    listing_link            text unique,
    location                text,                       -- Apify value; fallback regex on jd; null if not found
    posted_at               text,                       -- kept as text; source date strings are inconsistent
    jd                      text,                       -- html-stripped plain text; cleaned before insert
    prefilter_decision      prefilter_decision_type not null default 'not_run',
    prefilter_reasons       jsonb default '[]'::jsonb,
    disqualifier_flags      jsonb default '[]'::jsonb,
    agent_status            agent_status_type not null default 'not_ready',
    final_bucket            final_bucket_type,
    latest_ats_score        numeric(5,2),
    latest_evaluated_at     timestamptz,
    is_bookmarked           boolean not null default false,
    notes                   text,
    date_added              timestamptz not null default now(),
    last_seen_at            timestamptz not null default now(),
    seen_count              integer not null default 1
);

-- Resume versions
-- Stores the active resume/profile OpenClaw uses for JD matching.
-- You own this table; OpenClaw reads from it.
create table resume_versions (
    id              uuid primary key default gen_random_uuid(),
    resume_name     text,
    target_role     text,
    resume_text     text not null,
    is_active       boolean not null default false,
    created_at      timestamptz not null default now()
);

-- Handoff view: jobs the evaluation pipeline reads each run.
-- Only jobs that passed or were flagged ambiguous by pre-filter scripts,
-- are pending evaluation, and have a populated jd.
create or replace view v_pending_jobs as
select
    j.id,
    j.job_id,
    j.source,
    j.company_name,
    j.job_title,
    j.location,
    j.listing_link,
    j.posted_at,
    j.jd,
    j.prefilter_decision,
    j.prefilter_reasons,
    j.disqualifier_flags,
    j.date_added,
    j.last_seen_at
from jobs j
where
    j.prefilter_decision in ('pass', 'ambiguous')
    and j.agent_status = 'pending'
    and j.jd is not null
order by j.date_added desc;
