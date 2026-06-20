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
