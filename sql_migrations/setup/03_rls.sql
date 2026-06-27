-- Fresh DB setup: Row Level Security.
-- Run after 02_indexes.sql.
--
-- The Python pipeline uses SUPABASE_SERVICE_ROLE_KEY which bypasses RLS entirely.
-- These policies apply only to the dashboard (anon key + user JWT path).
-- Each user reads and mutates only their own rows.

ALTER TABLE public.jobs                    ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.job_evaluations         ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ats_requirement_matches ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.resume_versions         ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pipeline_runs           ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pipeline_config         ENABLE ROW LEVEL SECURITY;

CREATE POLICY jobs_owner ON public.jobs
    USING (auth.uid() = user_id)
    WITH CHECK (auth.uid() = user_id);

CREATE POLICY job_evaluations_owner ON public.job_evaluations
    USING (auth.uid() = user_id)
    WITH CHECK (auth.uid() = user_id);

CREATE POLICY ats_requirement_matches_owner ON public.ats_requirement_matches
    USING (auth.uid() = user_id)
    WITH CHECK (auth.uid() = user_id);

CREATE POLICY resume_versions_owner ON public.resume_versions
    USING (auth.uid() = user_id)
    WITH CHECK (auth.uid() = user_id);

CREATE POLICY pipeline_runs_owner ON public.pipeline_runs
    USING (auth.uid() = user_id)
    WITH CHECK (auth.uid() = user_id);

CREATE POLICY pipeline_config_owner ON public.pipeline_config
    USING (auth.uid() = user_id)
    WITH CHECK (auth.uid() = user_id);

-- platform_config: operator-level table, no user_id column.
-- Service role (Python backend) can write; authenticated users can only read.
ALTER TABLE public.platform_config ENABLE ROW LEVEL SECURITY;

CREATE POLICY platform_config_authenticated_read ON public.platform_config
    FOR SELECT TO authenticated USING (true);
