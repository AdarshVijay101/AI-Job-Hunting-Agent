-- Performance indexes for multi-tenant query patterns.
-- CONCURRENTLY omitted: Supabase SQL editor runs inside a transaction block,
-- which is incompatible with CONCURRENTLY. For a high-traffic production DB,
-- run each statement individually outside a transaction.
-- Run after enable_rls_policies.sql so indexes are built on the final schema.

-- Pipeline reads: dedup, prefilter, eval stage filter by user + status columns
CREATE INDEX IF NOT EXISTS jobs_user_status_idx
  ON public.jobs (user_id, prefilter_decision, agent_status);

-- Dashboard reads: job list filtered by stage and/or bucket
CREATE INDEX IF NOT EXISTS jobs_user_stage_bucket_idx
  ON public.jobs (user_id, application_stage, final_bucket);

-- job_evaluations: most common lookup is the latest evaluation for a job
CREATE INDEX IF NOT EXISTS job_evaluations_job_latest_idx
  ON public.job_evaluations (job_id, is_latest);

-- ats_requirement_matches: ProofDrawer loads all rows for one evaluation
CREATE INDEX IF NOT EXISTS ats_proof_eval_idx
  ON public.ats_requirement_matches (evaluation_id);
