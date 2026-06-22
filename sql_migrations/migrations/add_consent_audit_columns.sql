-- GDPR audit trail: record *what* was consented to, not just *when*.
-- consent_given_at (already exists) records the moment of consent.
-- consent_provider: LLM provider+model string at activation time (e.g. "anthropic/claude-sonnet-4-6").
-- consent_text_version: version of the disclosure copy shown in the modal.
--   Increment this string whenever the consent modal text changes so the audit
--   trail can show exactly which disclosure the user accepted.

ALTER TABLE public.resume_versions
  ADD COLUMN IF NOT EXISTS consent_provider      TEXT,
  ADD COLUMN IF NOT EXISTS consent_text_version  TEXT;
