create or replace view v_openclaw_pending_jobs as
select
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
    case j.prefilter_decision when 'pass' then 0 else 1 end as priority
from jobs j
where
    j.prefilter_decision in ('pass', 'ambiguous')
    and j.agent_status = 'pending'
    and j.jd is not null;
