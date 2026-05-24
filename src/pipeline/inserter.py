import os
from supabase import create_client, Client
from dotenv import load_dotenv
from src.pipeline.html_stripper import strip_html
from src.pipeline.location_fallback import resolve_location

load_dotenv()


def _get_supabase() -> Client:
    url = os.getenv("SUPABASE_URL")
    key = os.getenv("SUPABASE_SERVICE_ROLE_KEY")
    if not url or not key:
        raise EnvironmentError("SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY not set in .env")
    return create_client(url, key)


def insert_jobs(new_jobs: list[dict]) -> tuple[int, int]:
    """
    Cleans and inserts new jobs into the jobs table.
    Returns (inserted_count, error_count).
    """
    if not new_jobs:
        print("Inserter: no new jobs to insert")
        return 0, 0

    client = _get_supabase()
    inserted = 0
    errors = 0

    for job in new_jobs:
        try:
            clean_jd = strip_html(job.get("jd"))
            location = resolve_location(job.get("location"), clean_jd)

            row = {
                "job_title":    job.get("job_title"),
                "company_name": job.get("company_name"),
                "listing_link": job.get("listing_link"),
                "job_id":       job.get("job_id"),
                "source":       job.get("source"),
                "posted_at":    job.get("posted_at"),
                "jd":           clean_jd,
                "location":     location,
                # state machine defaults (enums have DB defaults, listed explicitly for clarity)
                "prefilter_decision": "not_run",
                "agent_status":       "not_ready",
            }

            client.table("jobs").insert(row).execute()
            inserted += 1

        except Exception as e:
            print(f"  ERROR inserting {job.get('listing_link')}: {e}")
            errors += 1

    print(f"Inserter: {inserted} inserted, {errors} errors")
    return inserted, errors
