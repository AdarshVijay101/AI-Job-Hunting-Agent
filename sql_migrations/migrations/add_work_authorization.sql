-- Add work_authorization JSONB column to resume_versions.
-- Stores { status, notes } — used by the LLM prompt as ground truth for work auth evaluation.
-- Run after add_ats_dashboard_summary_view.sql.

alter table public.resume_versions
  add column if not exists work_authorization jsonb;
