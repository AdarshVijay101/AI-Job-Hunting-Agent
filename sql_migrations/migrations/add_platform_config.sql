-- Platform-level operator controls (not per-user)
-- Run after: add_performance_indexes.sql
-- Add to setup/01_tables.sql for fresh databases.

CREATE TABLE IF NOT EXISTS platform_config (
    key        TEXT        PRIMARY KEY,
    value      JSONB       NOT NULL,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Seed initial controls. Adjust values to match your deployment capacity.
-- apify_max_items_ceiling: maximum `limit` per Apify run label (server enforced).
INSERT INTO platform_config (key, value) VALUES
    ('apify_max_items_ceiling', '500'::jsonb)
ON CONFLICT (key) DO NOTHING;

-- Authenticated users can read platform limits (e.g. to show ceiling hints in the UI).
-- Only service role can INSERT/UPDATE/DELETE (no user-facing write path exists).
ALTER TABLE platform_config ENABLE ROW LEVEL SECURITY;

CREATE POLICY "authenticated_read" ON platform_config
    FOR SELECT TO authenticated USING (true);
