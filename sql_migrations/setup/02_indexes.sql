-- Fresh DB setup: indexes.
-- Run after 01_tables.sql.

-- Partial unique index: only one is_latest=true row per job per user.
CREATE UNIQUE INDEX job_evaluations_one_latest_per_job
    ON public.job_evaluations (job_id, user_id)
    WHERE is_latest = true;

-- ats_requirement_matches — dashboard query performance
CREATE INDEX idx_ats_requirement_matches_evaluation_id
    ON public.ats_requirement_matches (evaluation_id);

CREATE INDEX idx_ats_requirement_matches_job_id
    ON public.ats_requirement_matches (job_id);

CREATE INDEX idx_ats_requirement_matches_resume_id
    ON public.ats_requirement_matches (resume_id);

CREATE INDEX idx_ats_requirement_matches_matched
    ON public.ats_requirement_matches (matched);

-- Multi-tenant query performance
CREATE INDEX IF NOT EXISTS jobs_user_status_idx
    ON public.jobs (user_id, prefilter_decision, agent_status);

CREATE INDEX IF NOT EXISTS jobs_user_stage_bucket_idx
    ON public.jobs (user_id, application_stage, final_bucket);

CREATE INDEX IF NOT EXISTS job_evaluations_job_latest_idx
    ON public.job_evaluations (job_id, is_latest);
