-- Week 2: Replace single-tenant is_latest index with per-user variant.
-- Drops the (job_id)-only index from add_is_latest_unique_index.sql and recreates
-- it on (job_id, user_id) so only one is_latest=true row exists per job per user.

DROP INDEX IF EXISTS public.job_evaluations_one_latest_per_job;

CREATE UNIQUE INDEX job_evaluations_one_latest_per_job
  ON public.job_evaluations (job_id, user_id)
  WHERE is_latest = true;
