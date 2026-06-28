-- Fresh DB setup: all tables at current schema state.
-- Run this first. auth.users is provided by Supabase Auth (no action needed).
-- Order matters: resume_versions and jobs have no cross-dependencies; pipeline_runs
-- and job_evaluations follow; ats_requirement_matches comes last.

-- ─── Enums ───────────────────────────────────────────────────────────────────

CREATE TYPE prefilter_decision_type  AS ENUM ('not_run', 'pass', 'ambiguous', 'discard', 'error');
CREATE TYPE agent_status_type        AS ENUM ('not_ready', 'pending', 'in_progress', 'evaluated', 'skipped', 'error');
CREATE TYPE final_bucket_type        AS ENUM ('QUALIFIED', 'AMBIGUOUS', 'DISQUALIFIED');
CREATE TYPE agent_run_type           AS ENUM ('scheduled', 'manual', 'reprocess');
CREATE TYPE agent_run_status_type    AS ENUM ('started', 'completed', 'failed');

-- ─── resume_versions ─────────────────────────────────────────────────────────

CREATE TABLE public.resume_versions (
    id                    uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
    resume_name           text,
    target_role           text,
    resume_text           text        NOT NULL,
    is_active             boolean     NOT NULL DEFAULT false,
    created_at            timestamptz NOT NULL DEFAULT now(),
    work_authorization    jsonb,
    relocation_preference text,
    relocation_notes      text,
    consent_given_at      timestamptz,
    consent_provider      text,
    consent_text_version  text,
    user_id               uuid        NOT NULL REFERENCES auth.users(id)
);

-- ─── jobs ─────────────────────────────────────────────────────────────────────

CREATE TABLE public.jobs (
    id                    uuid                    PRIMARY KEY DEFAULT gen_random_uuid(),
    job_id                text,
    source                text,
    company_name          text                    NOT NULL,
    job_title             text                    NOT NULL,
    listing_link          text,
    location              text,
    posted_at             text,
    jd                    text,
    prefilter_decision    prefilter_decision_type NOT NULL DEFAULT 'not_run',
    prefilter_reasons     jsonb                   DEFAULT '[]'::jsonb,
    disqualifier_flags    jsonb                   DEFAULT '[]'::jsonb,
    agent_status          agent_status_type       NOT NULL DEFAULT 'not_ready',
    final_bucket          final_bucket_type,
    latest_ats_score      numeric(5,2),
    latest_evaluated_at   timestamptz,
    is_bookmarked         boolean                 NOT NULL DEFAULT false,
    notes                 text,
    application_stage     text                    NOT NULL DEFAULT 'saved'
                              CHECK (application_stage IN
                                ('saved','applied','interviewing','offered',
                                 'rejected','withdrawn','not_applied')),
    date_added            timestamptz             NOT NULL DEFAULT now(),
    last_seen_at          timestamptz             NOT NULL DEFAULT now(),
    seen_count            integer                 NOT NULL DEFAULT 1,
    user_id               uuid                    NOT NULL REFERENCES auth.users(id),
    CONSTRAINT jobs_listing_link_user_unique UNIQUE (listing_link, user_id)
);

-- ─── pipeline_runs ────────────────────────────────────────────────────────────

CREATE TABLE public.pipeline_runs (
    id                  uuid                  PRIMARY KEY DEFAULT gen_random_uuid(),
    run_type            agent_run_type        NOT NULL DEFAULT 'scheduled',
    model_name          text,
    resume_id           uuid                  REFERENCES public.resume_versions(id) ON DELETE SET NULL,
    status              agent_run_status_type NOT NULL DEFAULT 'started',
    input_count         integer               NOT NULL DEFAULT 0,
    evaluated_count     integer               NOT NULL DEFAULT 0,
    qualified_count     integer               NOT NULL DEFAULT 0,
    ambiguous_count     integer               NOT NULL DEFAULT 0,
    disqualified_count  integer               NOT NULL DEFAULT 0,
    error_count         integer               NOT NULL DEFAULT 0,
    error_message       text,
    started_at          timestamptz           NOT NULL DEFAULT now(),
    completed_at        timestamptz,
    user_id             uuid                  NOT NULL REFERENCES auth.users(id)
);

-- ─── job_evaluations ─────────────────────────────────────────────────────────

CREATE TABLE public.job_evaluations (
    id                       uuid              PRIMARY KEY DEFAULT gen_random_uuid(),
    job_id                   uuid              NOT NULL REFERENCES public.jobs(id) ON DELETE CASCADE,
    resume_id                uuid              REFERENCES public.resume_versions(id) ON DELETE SET NULL,
    agent_run_id             uuid              REFERENCES public.pipeline_runs(id) ON DELETE SET NULL,
    model_name               text,
    ats_score                numeric(5,2)      NOT NULL CHECK (ats_score >= 0 AND ats_score <= 100),
    decision                 final_bucket_type NOT NULL,
    confidence               numeric(5,2),
    tech_stack_score         numeric(5,2),
    seniority_score          numeric(5,2),
    domain_score             numeric(5,2),
    clearance_score          numeric(5,2),
    overall_fit_score        numeric(5,2),
    matched_required_skills  jsonb             DEFAULT '[]'::jsonb,
    missing_required_skills  jsonb             DEFAULT '[]'::jsonb,
    matched_preferred_skills jsonb             DEFAULT '[]'::jsonb,
    missing_preferred_skills jsonb             DEFAULT '[]'::jsonb,
    hard_gate_found          boolean           NOT NULL DEFAULT false,
    hard_gate_phrase         text,
    risk_flags               jsonb             DEFAULT '[]'::jsonb,
    disqualification_reasons jsonb             DEFAULT '[]'::jsonb,
    reasoning_summary        text,
    recommendation           text,
    top_strengths            jsonb             DEFAULT '[]'::jsonb,
    top_gaps                 jsonb             DEFAULT '[]'::jsonb,
    llm_output               jsonb             DEFAULT '{}'::jsonb,
    is_latest                boolean           NOT NULL DEFAULT true,
    evaluated_at             timestamptz       NOT NULL DEFAULT now(),
    user_id                  uuid              NOT NULL REFERENCES auth.users(id)
);

-- ─── ats_requirement_matches ─────────────────────────────────────────────────

CREATE TABLE public.ats_requirement_matches (
    id                     uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
    evaluation_id          uuid        NOT NULL REFERENCES public.job_evaluations(id) ON DELETE CASCADE,
    job_id                 uuid        NOT NULL REFERENCES public.jobs(id) ON DELETE CASCADE,
    resume_id              uuid        NOT NULL REFERENCES public.resume_versions(id) ON DELETE RESTRICT,
    requirement_type       text        NOT NULL,
    requirement_text       text        NOT NULL,
    requirement_importance text        NOT NULL,
    matched                boolean     NOT NULL,
    match_strength         text        NOT NULL,
    jd_evidence_quote      text,
    resume_evidence_quote  text,
    score_awarded          numeric(5,2),
    max_score              numeric(5,2),
    explanation            text,
    uncertainty_reason     text,
    created_at             timestamptz DEFAULT now(),
    user_id                uuid        NOT NULL REFERENCES auth.users(id)
);

-- ─── pipeline_config ─────────────────────────────────────────────────────────
-- One row per (user, config key). Users configure via the Settings page UI.

CREATE TABLE public.pipeline_config (
    user_id    uuid        NOT NULL REFERENCES auth.users(id),
    key        text        NOT NULL,
    value      jsonb       NOT NULL,
    updated_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (user_id, key)
);

-- ─── platform_config ─────────────────────────────────────────────────────────
-- Operator-level controls (no user_id). Updated via Supabase SQL editor —
-- no service restart needed. Authenticated users can read (for UI hints).

CREATE TABLE public.platform_config (
    key        text        PRIMARY KEY,
    value      jsonb       NOT NULL,
    updated_at timestamptz NOT NULL DEFAULT now()
);

-- Seed initial controls. Adjust values to match your deployment capacity.
INSERT INTO public.platform_config (key, value) VALUES
    ('apify_max_items_ceiling',    '500'::jsonb),
    ('per_user_cooldown_minutes',              '120'::jsonb),
    ('daily_cap_per_user',                     '3'::jsonb),
    ('max_evaluations_ceiling',               '50'::jsonb),
    ('max_concurrent_evaluations_ceiling',     '5'::jsonb),
    ('global_concurrent_runs_cap',             '5'::jsonb)
ON CONFLICT (key) DO NOTHING;
