-- PII consent gate: record when a user explicitly consented to their resume
-- being sent to a third-party LLM provider for job evaluation.
-- NULL means the profile was created before the consent gate was added
-- or has never been activated since.

ALTER TABLE public.resume_versions
  ADD COLUMN IF NOT EXISTS consent_given_at TIMESTAMPTZ;
