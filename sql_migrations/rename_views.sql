-- Rename views and tables to remove openclaw branding.
-- Run this against your existing Supabase instance.
-- IF EXISTS means this is safe to re-run on a fresh setup where the old names
-- were never created (migration files already use the new names).

ALTER VIEW  IF EXISTS v_openclaw_pending_jobs       RENAME TO v_pending_jobs;
ALTER VIEW  IF EXISTS v_openclaw_ranked_jobs        RENAME TO v_ranked_jobs;
ALTER VIEW  IF EXISTS v_openclaw_all_evaluated_jobs RENAME TO v_all_evaluated_jobs;
ALTER TABLE IF EXISTS openclaw_agent_runs           RENAME TO pipeline_runs;
