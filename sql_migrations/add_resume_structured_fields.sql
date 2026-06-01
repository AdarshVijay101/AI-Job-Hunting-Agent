-- Adds structured fields to resume_versions.
-- resume_text remains the assembled plain-text output read by the OpenClaw orchestrator.
-- All new columns are nullable so existing rows are unaffected.

alter table public.resume_versions
  add column if not exists first_name            text,
  add column if not exists last_name             text,
  add column if not exists phone                 text,
  add column if not exists email                 text,
  add column if not exists linkedin_url          text,
  add column if not exists github_url            text,
  add column if not exists experience            text,
  add column if not exists current_location      text,
  add column if not exists relocation_preference text;
