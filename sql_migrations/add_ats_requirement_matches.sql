-- ATS Verification Layer v1: Requirement-level match proof table.
-- Additive only. Does not alter existing tables.
-- Run this in Supabase SQL Editor after reviewing.

create table if not exists public.ats_requirement_matches (
    id                      uuid primary key default gen_random_uuid(),
    evaluation_id           uuid not null references public.job_evaluations(id) on delete cascade,
    job_id                  uuid not null references public.jobs(id) on delete cascade,
    resume_id               uuid not null references public.resume_versions(id) on delete restrict,
    requirement_type        text not null,
    requirement_text        text not null,
    requirement_importance  text not null,
    matched                 boolean not null,
    match_strength          text not null,
    jd_evidence_quote       text,
    resume_evidence_quote   text,
    score_awarded           numeric(5,2),
    max_score               numeric(5,2),
    explanation             text,
    uncertainty_reason      text,
    created_at              timestamptz default now()
);

-- Indexes for dashboard query performance
create index if not exists idx_ats_requirement_matches_evaluation_id
    on public.ats_requirement_matches (evaluation_id);

create index if not exists idx_ats_requirement_matches_job_id
    on public.ats_requirement_matches (job_id);

create index if not exists idx_ats_requirement_matches_resume_id
    on public.ats_requirement_matches (resume_id);

create index if not exists idx_ats_requirement_matches_matched
    on public.ats_requirement_matches (matched);
