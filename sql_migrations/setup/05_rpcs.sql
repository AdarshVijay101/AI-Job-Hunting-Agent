-- Fresh DB setup: all RPC functions.
-- Run after 04_views.sql.
--
-- Analytics RPCs use SECURITY INVOKER (default). The dashboard client presents
-- a user JWT, so auth.uid() is set per call and RLS on base tables automatically
-- scopes each aggregate to the calling user's rows.
--
-- increment_seen_batch uses an explicit p_user_id parameter because it is called
-- by the Python pipeline via the service role key (which bypasses RLS).

-- ─── increment_seen_batch ────────────────────────────────────────────────────

CREATE OR REPLACE FUNCTION public.increment_seen_batch(
    p_links   text[],
    p_now     timestamptz,
    p_user_id uuid
)
RETURNS void
LANGUAGE sql AS $$
    UPDATE public.jobs
    SET seen_count   = seen_count + 1,
        last_seen_at = p_now
    WHERE listing_link = ANY(p_links)
      AND user_id = p_user_id;
$$;

-- ─── analytics_overview ──────────────────────────────────────────────────────

CREATE OR REPLACE FUNCTION public.analytics_overview()
RETURNS TABLE (
    total           bigint,
    pass_count      bigint,
    evaluated_count bigint,
    qualified_count bigint,
    ambiguous_count bigint,
    avg_ats_score   numeric
)
LANGUAGE sql STABLE SECURITY INVOKER AS $$
    SELECT
        COUNT(*)                                                                              AS total,
        COUNT(*) FILTER (WHERE prefilter_decision IN ('pass', 'ambiguous'))                   AS pass_count,
        COUNT(*) FILTER (WHERE agent_status = 'evaluated')                                    AS evaluated_count,
        COUNT(*) FILTER (WHERE final_bucket = 'QUALIFIED')                                    AS qualified_count,
        COUNT(*) FILTER (WHERE final_bucket = 'AMBIGUOUS')                                    AS ambiguous_count,
        ROUND(AVG(latest_ats_score) FILTER (WHERE latest_ats_score IS NOT NULL)::numeric, 1) AS avg_ats_score
    FROM public.jobs;
$$;

-- ─── analytics_jobs_per_day ──────────────────────────────────────────────────

CREATE OR REPLACE FUNCTION public.analytics_jobs_per_day()
RETURNS TABLE (date text, count bigint)
LANGUAGE sql STABLE SECURITY INVOKER AS $$
    SELECT
        to_char(date_added::date, 'YYYY-MM-DD') AS date,
        COUNT(*)                                AS count
    FROM public.jobs
    WHERE date_added IS NOT NULL
    GROUP BY date_added::date
    ORDER BY date_added::date;
$$;

-- ─── analytics_funnel_stages ─────────────────────────────────────────────────

CREATE OR REPLACE FUNCTION public.analytics_funnel_stages()
RETURNS TABLE (stage text, count bigint, pct integer)
LANGUAGE sql STABLE SECURITY INVOKER AS $$
    WITH totals AS (
        SELECT
            COUNT(*)                                                             AS total,
            COUNT(*) FILTER (WHERE prefilter_decision IN ('pass', 'ambiguous')) AS passed,
            COUNT(*) FILTER (WHERE agent_status = 'evaluated')                  AS evaluated,
            COUNT(*) FILTER (WHERE final_bucket = 'QUALIFIED')                  AS qualified
        FROM public.jobs
    )
    SELECT stage, count, pct FROM (
        SELECT 'Total Fetched'     AS stage, total     AS count, 100 AS pct, 1 AS ord FROM totals
        UNION ALL
        SELECT 'Passed Pre-filter' AS stage, passed    AS count,
            CASE WHEN total = 0 THEN 0 ELSE ROUND(passed    * 100.0 / total)::integer END, 2 FROM totals
        UNION ALL
        SELECT 'Agent Evaluated'   AS stage, evaluated AS count,
            CASE WHEN total = 0 THEN 0 ELSE ROUND(evaluated * 100.0 / total)::integer END, 3 FROM totals
        UNION ALL
        SELECT 'Qualified'         AS stage, qualified AS count,
            CASE WHEN total = 0 THEN 0 ELSE ROUND(qualified * 100.0 / total)::integer END, 4 FROM totals
    ) t ORDER BY ord;
$$;

-- ─── analytics_prefilter_reasons ─────────────────────────────────────────────

CREATE OR REPLACE FUNCTION public.analytics_prefilter_reasons()
RETURNS TABLE (code text, label text, count bigint)
LANGUAGE sql STABLE SECURITY INVOKER AS $$
    SELECT
        r.reason_code AS code,
        CASE r.reason_code
            WHEN 'SPONSORSHIP_NOT_OFFERED'   THEN 'Sponsorship not offered'
            WHEN 'ITAR_RESTRICTION'          THEN 'ITAR / export control'
            WHEN 'ACTIVE_CLEARANCE_REQUIRED' THEN 'Active clearance required'
            WHEN 'IMPLICIT_DISQUALIFIER'     THEN 'Implicit disqualifier'
            WHEN 'LOW_FIT_SCORE'             THEN 'Low fit score'
            WHEN 'DUPLICATE_POSTING'         THEN 'Duplicate posting'
            ELSE r.reason_code
        END AS label,
        COUNT(*) AS count
    FROM public.jobs j,
        jsonb_to_recordset(j.prefilter_reasons) AS r(reason_code text, reason_text text)
    WHERE j.prefilter_reasons IS NOT NULL
      AND jsonb_array_length(j.prefilter_reasons) > 0
    GROUP BY r.reason_code
    ORDER BY count DESC;
$$;

-- ─── analytics_score_distribution ────────────────────────────────────────────

CREATE OR REPLACE FUNCTION public.analytics_score_distribution()
RETURNS TABLE (range text, qualified bigint, ambiguous bigint, disqualified bigint)
LANGUAGE sql STABLE SECURITY INVOKER AS $$
    WITH ranges AS (
        SELECT * FROM (VALUES
            (1, '0–19'),
            (2, '20–39'),
            (3, '40–59'),
            (4, '60–79'),
            (5, '80–100')
        ) AS r(ord, range)
    ),
    bucketed AS (
        SELECT
            decision,
            CASE
                WHEN ats_score BETWEEN 0   AND 19  THEN '0–19'
                WHEN ats_score BETWEEN 20  AND 39  THEN '20–39'
                WHEN ats_score BETWEEN 40  AND 59  THEN '40–59'
                WHEN ats_score BETWEEN 60  AND 79  THEN '60–79'
                WHEN ats_score BETWEEN 80  AND 100 THEN '80–100'
            END AS range
        FROM public.job_evaluations
        WHERE is_latest = true
    )
    SELECT
        r.range,
        COALESCE(SUM(CASE WHEN b.decision = 'QUALIFIED'    THEN 1 ELSE 0 END), 0) AS qualified,
        COALESCE(SUM(CASE WHEN b.decision = 'AMBIGUOUS'    THEN 1 ELSE 0 END), 0) AS ambiguous,
        COALESCE(SUM(CASE WHEN b.decision = 'DISQUALIFIED' THEN 1 ELSE 0 END), 0) AS disqualified
    FROM ranges r
    LEFT JOIN bucketed b ON b.range = r.range
    GROUP BY r.range, r.ord
    ORDER BY r.ord;
$$;

-- ─── analytics_dimension_averages ────────────────────────────────────────────

CREATE OR REPLACE FUNCTION public.analytics_dimension_averages()
RETURNS TABLE (dimension text, avg numeric)
LANGUAGE sql STABLE SECURITY INVOKER AS $$
    WITH avgs AS (
        SELECT
            ROUND(AVG(tech_stack_score)::numeric,  1) AS tech_stack,
            ROUND(AVG(seniority_score)::numeric,   1) AS seniority,
            ROUND(AVG(domain_score)::numeric,      1) AS domain,
            ROUND(AVG(clearance_score)::numeric,   1) AS clearance,
            ROUND(AVG(overall_fit_score)::numeric, 1) AS overall_fit
        FROM public.job_evaluations
        WHERE is_latest = true
    )
    SELECT 'Tech Stack'  AS dimension, tech_stack  AS avg FROM avgs UNION ALL
    SELECT 'Seniority'   AS dimension, seniority   AS avg FROM avgs UNION ALL
    SELECT 'Domain'      AS dimension, domain      AS avg FROM avgs UNION ALL
    SELECT 'Clearance'   AS dimension, clearance   AS avg FROM avgs UNION ALL
    SELECT 'Overall Fit' AS dimension, overall_fit AS avg FROM avgs;
$$;

-- ─── analytics_top_missing_skills ────────────────────────────────────────────

CREATE OR REPLACE FUNCTION public.analytics_top_missing_skills(n integer DEFAULT 10)
RETURNS TABLE (skill text, count bigint)
LANGUAGE sql STABLE SECURITY INVOKER AS $$
    SELECT
        skill,
        COUNT(*) AS count
    FROM public.job_evaluations,
        jsonb_array_elements_text(missing_required_skills) AS skill
    WHERE is_latest = true
      AND missing_required_skills IS NOT NULL
      AND jsonb_array_length(missing_required_skills) > 0
    GROUP BY skill
    ORDER BY count DESC
    LIMIT n;
$$;

-- ─── analytics_top_companies ─────────────────────────────────────────────────

CREATE OR REPLACE FUNCTION public.analytics_top_companies(n integer DEFAULT 10)
RETURNS TABLE (company text, count bigint)
LANGUAGE sql STABLE SECURITY INVOKER AS $$
    SELECT
        company_name AS company,
        COUNT(*)     AS count
    FROM public.jobs
    WHERE final_bucket = 'QUALIFIED'
      AND company_name IS NOT NULL
    GROUP BY company_name
    ORDER BY count DESC
    LIMIT n;
$$;

-- ─── analytics_top_hard_gated_companies ──────────────────────────────────────

CREATE OR REPLACE FUNCTION public.analytics_top_hard_gated_companies(n integer DEFAULT 10)
RETURNS TABLE (company text, count bigint, top_phrase text)
LANGUAGE sql STABLE SECURITY INVOKER AS $$
    WITH hard_gated AS (
        SELECT j.company_name, e.hard_gate_phrase
        FROM public.job_evaluations e
        JOIN public.jobs j ON j.id = e.job_id
        WHERE e.is_latest = true
          AND e.hard_gate_found = true
          AND j.company_name IS NOT NULL
    ),
    phrase_counts AS (
        SELECT company_name, hard_gate_phrase, COUNT(*) AS phrase_cnt
        FROM hard_gated
        GROUP BY company_name, hard_gate_phrase
    ),
    top_phrases AS (
        SELECT DISTINCT ON (company_name) company_name, hard_gate_phrase
        FROM phrase_counts
        ORDER BY company_name, phrase_cnt DESC
    ),
    company_totals AS (
        SELECT company_name, COUNT(*) AS total
        FROM hard_gated
        GROUP BY company_name
    )
    SELECT ct.company_name AS company, ct.total AS count, tp.hard_gate_phrase AS top_phrase
    FROM company_totals ct
    JOIN top_phrases tp ON tp.company_name = ct.company_name
    ORDER BY ct.total DESC
    LIMIT n;
$$;
