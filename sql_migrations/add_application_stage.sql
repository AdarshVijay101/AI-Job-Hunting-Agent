-- Add application_stage tracking column to the jobs table.
-- Tracks candidate's CRM stage for each job posting.
-- Default 'saved' matches the pipeline's initial state.
ALTER TABLE jobs
  ADD COLUMN IF NOT EXISTS application_stage TEXT NOT NULL DEFAULT 'saved'
  CHECK (application_stage IN ('saved','applied','interviewing','offered','rejected','withdrawn','not_applied'));
