-- Week 2: Backfill user_id for all existing rows.
-- Run AFTER add_user_id_columns.sql.
--
-- Get your UUID: Supabase Dashboard → Authentication → Users → copy UUID of your account.
-- Replace '<YOUR-AUTH-UUID>' below before running.

DO $$
DECLARE
  owner_id UUID := '<YOUR-AUTH-UUID>';
BEGIN
  UPDATE public.jobs                    SET user_id = owner_id WHERE user_id IS NULL;
  UPDATE public.job_evaluations         SET user_id = owner_id WHERE user_id IS NULL;
  UPDATE public.ats_requirement_matches SET user_id = owner_id WHERE user_id IS NULL;
  UPDATE public.resume_versions         SET user_id = owner_id WHERE user_id IS NULL;
  UPDATE public.pipeline_runs           SET user_id = owner_id WHERE user_id IS NULL;
  UPDATE public.pipeline_config         SET user_id = owner_id WHERE user_id IS NULL;
END $$;
