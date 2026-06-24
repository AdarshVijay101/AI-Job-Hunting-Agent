import logging
from src.db import get_supabase_client

logger = logging.getLogger(__name__)
from src.pipeline.html_stripper import strip_html
from src.pipeline.location_fallback import resolve_location


def insert_jobs(new_jobs: list[dict], user_id: str) -> tuple[int, int]:
    if not new_jobs:
        logger.info("[%s] inserter: no new jobs", user_id[:8])
        return 0, 0

    client = get_supabase_client()

    rows = []
    for job in new_jobs:
        clean_jd = strip_html(job.get("jd"))
        rows.append({
            "job_title":          job.get("job_title"),
            "company_name":       job.get("company_name"),
            "listing_link":       job.get("listing_link"),
            "job_id":             job.get("job_id"),
            "source":             job.get("source"),
            "posted_at":          job.get("posted_at"),
            "jd":                 clean_jd,
            "location":           resolve_location(job.get("location"), clean_jd),
            "prefilter_decision": "not_run",
            "agent_status":       "not_ready",
            "user_id":            user_id,
        })

    try:
        client.table("jobs").upsert(rows, on_conflict="listing_link,user_id", ignore_duplicates=True).execute()
        logger.info("[%s] inserter: %d upserted", user_id[:8], len(rows))
        return len(rows), 0
    except Exception as e:
        links = [r.get("listing_link", "<no-url>") for r in rows[:5]]
        logger.error("[%s] inserter error (%d rows, first 5 links: %s): %s", user_id[:8], len(rows), links, e)
        return 0, len(rows)
