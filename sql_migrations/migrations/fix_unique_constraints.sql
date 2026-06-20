-- Week 2: Enforce NOT NULL on user_id, fix jobs UNIQUE, fix pipeline_config PK.
-- Run AFTER backfill_user_id.sql (all rows must have user_id set).

-- Enforce NOT NULL now that backfill is complete
ALTER TABLE public.jobs                    ALTER COLUMN user_id SET NOT NULL;
ALTER TABLE public.job_evaluations         ALTER COLUMN user_id SET NOT NULL;
ALTER TABLE public.ats_requirement_matches ALTER COLUMN user_id SET NOT NULL;
ALTER TABLE public.resume_versions         ALTER COLUMN user_id SET NOT NULL;
ALTER TABLE public.pipeline_runs           ALTER COLUMN user_id SET NOT NULL;
ALTER TABLE public.pipeline_config         ALTER COLUMN user_id SET NOT NULL;

-- Fix jobs: global UNIQUE(listing_link) → per-user UNIQUE(listing_link, user_id).
-- Without this, two users sharing the same job URL would collide on insert.
ALTER TABLE public.jobs DROP CONSTRAINT IF EXISTS jobs_listing_link_key;
ALTER TABLE public.jobs ADD CONSTRAINT jobs_listing_link_user_unique
  UNIQUE (listing_link, user_id);

-- Fix pipeline_config: key-only PK → composite PK (user_id, key).
-- Allows each user to have their own apify/pipeline/profile config rows.
ALTER TABLE public.pipeline_config DROP CONSTRAINT IF EXISTS pipeline_config_pkey;
ALTER TABLE public.pipeline_config ADD PRIMARY KEY (user_id, key);
