-- Add per-user run-limit controls to platform_config.
--
-- per_user_cooldown_minutes : minimum minutes between pipeline runs for the same user
-- daily_cap_per_user        : maximum pipeline runs per user per UTC calendar day
--
-- Adjust values in the Supabase SQL editor — no service restart required.

INSERT INTO platform_config (key, value) VALUES
    ('per_user_cooldown_minutes', '120'::jsonb),
    ('daily_cap_per_user',        '3'::jsonb)
ON CONFLICT (key) DO NOTHING;
