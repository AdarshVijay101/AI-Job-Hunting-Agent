-- Week 2: Add user_id (nullable) to all six data tables.
-- Run BEFORE backfill_user_id.sql. Nullable so existing rows don't fail.

ALTER TABLE public.jobs                    ADD COLUMN IF NOT EXISTS user_id UUID REFERENCES auth.users(id);
ALTER TABLE public.job_evaluations         ADD COLUMN IF NOT EXISTS user_id UUID REFERENCES auth.users(id);
ALTER TABLE public.ats_requirement_matches ADD COLUMN IF NOT EXISTS user_id UUID REFERENCES auth.users(id);
ALTER TABLE public.resume_versions         ADD COLUMN IF NOT EXISTS user_id UUID REFERENCES auth.users(id);
ALTER TABLE public.pipeline_runs           ADD COLUMN IF NOT EXISTS user_id UUID REFERENCES auth.users(id);
ALTER TABLE public.pipeline_config         ADD COLUMN IF NOT EXISTS user_id UUID REFERENCES auth.users(id);
