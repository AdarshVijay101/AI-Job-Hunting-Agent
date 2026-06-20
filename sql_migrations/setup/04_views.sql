-- Fresh DB setup: all five dashboard views.
-- Run after 03_rls.sql.
--
-- security_invoker = true makes each view run as the calling user so RLS on the
-- base tables automatically scopes results to that user's rows — no extra WHERE
-- clauses needed in the view SQL itself.

-- ─── v_ranked_jobs ───────────────────────────────────────────────────────────
-- Primary dashboard view: evaluated jobs ranked by decision + ATS score.

CREATE VIEW public.v_ranked_jobs WITH (security_invoker = true) AS
SELECT
    j.id                        AS job_id,
    j.source,
    j.company_name,
    j.job_title,
    j.location,
    j.listing_link,
    j.posted_at,
    j.final_bucket,
    j.latest_ats_score,
    j.latest_evaluated_at,
    j.is_bookmarked,
    j.notes,
    j.application_stage,
    j.user_id,
    e.id                        AS evaluation_id,
    e.ats_score,
    e.decision,
    e.confidence,
    e.tech_stack_score,
    e.seniority_score,
    e.domain_score,
    e.clearance_score,
    e.overall_fit_score,
    e.reasoning_summary,
    e.recommendation,
    e.top_strengths,
    e.top_gaps,
    e.matched_required_skills,
    e.missing_required_skills,
    e.hard_gate_found,
    e.risk_flags,
    e.evaluated_at
FROM public.jobs j
JOIN public.job_evaluations e
    ON e.job_id = j.id
    AND e.is_latest = true
ORDER BY
    CASE e.decision
        WHEN 'QUALIFIED'    THEN 1
        WHEN 'AMBIGUOUS'    THEN 2
        WHEN 'DISQUALIFIED' THEN 3
    END,
    e.ats_score DESC,
    e.evaluated_at DESC;

-- ─── v_ats_evaluation_summary ────────────────────────────────────────────────
-- Per-evaluation proof counts used by the ATS Summary page.

CREATE VIEW public.v_ats_evaluation_summary WITH (security_invoker = true) AS
SELECT
    e.id                        AS evaluation_id,
    e.job_id,
    e.resume_id,
    r.resume_name,
    r.target_role,
    j.company_name,
    j.job_title,
    j.location,
    j.listing_link,
    j.source,
    j.application_stage,
    j.notes,
    j.user_id,
    e.model_name,
    e.ats_score,
    e.decision,
    e.confidence,
    e.tech_stack_score,
    e.seniority_score,
    e.domain_score,
    e.clearance_score,
    e.overall_fit_score,
    j.latest_ats_score,
    j.final_bucket,
    e.evaluated_at,
    COALESCE(COUNT(m.id), 0)                                                                            AS proof_rows,
    COALESCE(COUNT(m.id) FILTER (WHERE m.matched = true), 0)                                            AS matched_rows,
    COALESCE(COUNT(m.id) FILTER (WHERE m.matched = false), 0)                                           AS missing_rows,
    COALESCE(COUNT(m.id) FILTER (WHERE m.requirement_importance = 'HARD_GATE'), 0)                      AS hard_gate_rows,
    COALESCE(COUNT(m.id) FILTER (WHERE m.requirement_importance = 'HARD_GATE' AND m.matched = false), 0) AS hard_gate_failed_rows,
    COALESCE(COUNT(m.id) FILTER (WHERE m.requirement_importance = 'REQUIRED'), 0)                       AS required_rows,
    COALESCE(COUNT(m.id) FILTER (WHERE m.requirement_importance = 'REQUIRED' AND m.matched = true), 0)  AS required_matched_rows,
    COALESCE(COUNT(m.id) FILTER (WHERE m.requirement_importance = 'PREFERRED'), 0)                      AS preferred_rows,
    COALESCE(COUNT(m.id) FILTER (WHERE m.requirement_importance = 'PREFERRED' AND m.matched = true), 0) AS preferred_matched_rows
FROM public.job_evaluations e
JOIN public.jobs j
    ON j.id = e.job_id
LEFT JOIN public.resume_versions r
    ON r.id = e.resume_id
LEFT JOIN public.ats_requirement_matches m
    ON m.evaluation_id = e.id
WHERE e.is_latest = true
GROUP BY
    e.id, e.job_id, e.resume_id,
    r.resume_name, r.target_role,
    j.company_name, j.job_title, j.location, j.listing_link, j.source,
    j.application_stage, j.notes, j.user_id,
    e.model_name,
    e.ats_score, e.decision, e.confidence,
    e.tech_stack_score, e.seniority_score, e.domain_score, e.clearance_score,
    e.overall_fit_score,
    j.latest_ats_score, j.final_bucket,
    e.evaluated_at
ORDER BY
    e.evaluated_at DESC,
    e.ats_score DESC;

-- ─── v_ats_match_proof ───────────────────────────────────────────────────────
-- Per-requirement rows with evidence quotes. Powers the Proof Drawer.

CREATE VIEW public.v_ats_match_proof WITH (security_invoker = true) AS
SELECT
    m.id                        AS match_id,
    m.evaluation_id,
    m.job_id,
    m.resume_id,
    r.resume_name,
    r.target_role,
    j.company_name,
    j.job_title,
    j.location,
    j.listing_link,
    j.source,
    j.user_id,
    e.ats_score,
    e.decision,
    e.confidence,
    e.tech_stack_score,
    e.seniority_score,
    e.domain_score,
    e.clearance_score,
    e.overall_fit_score,
    e.evaluated_at,
    m.requirement_type,
    m.requirement_importance,
    m.requirement_text,
    m.matched,
    m.match_strength,
    m.jd_evidence_quote,
    m.resume_evidence_quote,
    m.score_awarded,
    m.max_score,
    m.explanation,
    m.uncertainty_reason,
    m.created_at                AS proof_created_at
FROM public.ats_requirement_matches m
JOIN public.job_evaluations e
    ON e.id = m.evaluation_id
JOIN public.jobs j
    ON j.id = m.job_id
JOIN public.resume_versions r
    ON r.id = m.resume_id
ORDER BY
    e.evaluated_at DESC,
    e.ats_score DESC,
    CASE m.requirement_importance
        WHEN 'HARD_GATE'       THEN 1
        WHEN 'REQUIRED'        THEN 2
        WHEN 'RESPONSIBILITY'  THEN 3
        WHEN 'PREFERRED'       THEN 4
        ELSE 5
    END,
    m.matched DESC;

-- ─── v_all_evaluated_jobs ────────────────────────────────────────────────────
-- Full evaluation history per job (no is_latest filter). Powers the All Jobs page.

CREATE VIEW public.v_all_evaluated_jobs WITH (security_invoker = true) AS
SELECT
    j.id                        AS job_id,
    j.source,
    j.company_name,
    j.job_title,
    j.location,
    j.listing_link,
    j.posted_at,
    j.final_bucket,
    j.latest_ats_score,
    j.latest_evaluated_at,
    j.is_bookmarked,
    j.notes,
    j.user_id,
    e.id                        AS evaluation_id,
    e.ats_score,
    e.decision,
    e.confidence,
    e.tech_stack_score,
    e.seniority_score,
    e.domain_score,
    e.clearance_score,
    e.overall_fit_score,
    e.reasoning_summary,
    e.recommendation,
    e.top_strengths,
    e.top_gaps,
    e.matched_required_skills,
    e.missing_required_skills,
    e.hard_gate_found,
    e.risk_flags,
    e.evaluated_at
FROM public.jobs j
JOIN public.job_evaluations e
    ON e.job_id = j.id
ORDER BY
    e.evaluated_at DESC,
    e.ats_score DESC;

-- ─── v_pending_jobs ──────────────────────────────────────────────────────────
-- Pipeline handoff view: jobs the evaluation pipeline reads each run.

CREATE VIEW public.v_pending_jobs WITH (security_invoker = true) AS
SELECT
    j.id,
    j.job_id,
    j.source,
    j.company_name,
    j.job_title,
    j.location,
    j.listing_link,
    j.posted_at,
    j.jd,
    j.prefilter_decision,
    j.prefilter_reasons,
    j.disqualifier_flags,
    j.date_added,
    j.last_seen_at,
    j.user_id,
    CASE j.prefilter_decision WHEN 'pass' THEN 0 ELSE 1 END AS priority
FROM public.jobs j
WHERE
    j.prefilter_decision IN ('pass', 'ambiguous')
    AND j.agent_status = 'pending'
    AND j.jd IS NOT NULL;
