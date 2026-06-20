    -- Enforce at the DB level that only one is_latest = true row can exist per job.
    -- Without this, concurrent pipeline workers can both mark the same job's evaluation
    -- as is_latest = true — both commits succeed and dashboard views return duplicate rows.
    --
    -- Single-tenant version: keyed on job_id only.
    -- Phase 2.2 note: once user_id is added to job_evaluations (add_user_id_columns.sql),
    -- drop this index and recreate it on (job_id, user_id) WHERE is_latest = true so each
    -- user can have their own is_latest row for the same job.
    --
    -- CONCURRENTLY: builds without locking the table; safe to run in production.

    CREATE UNIQUE INDEX CONCURRENTLY IF NOT EXISTS job_evaluations_one_latest_per_job
        ON public.job_evaluations (job_id)
        WHERE is_latest = true;
