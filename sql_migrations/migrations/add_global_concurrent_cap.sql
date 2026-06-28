-- Phase 2.2: add global_concurrent_runs_cap to platform_config.
-- Controls the maximum number of pipeline subprocesses that can run
-- simultaneously across all users. Operator sets via Supabase SQL editor.
-- Default 5 — safe upper bound for a t3.medium with 10 users.

INSERT INTO public.platform_config (key, value)
VALUES ('global_concurrent_runs_cap', '5'::jsonb)
ON CONFLICT (key) DO NOTHING;
