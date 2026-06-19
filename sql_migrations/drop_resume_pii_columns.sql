-- Remove PII columns that are no longer collected or sent to the LLM.
-- resume_text (assembled plain-text) is the sole input to the evaluation engine.

alter table public.resume_versions
  drop column if exists first_name,
  drop column if exists last_name,
  drop column if exists phone,
  drop column if exists email,
  drop column if exists linkedin_url,
  drop column if exists github_url;
