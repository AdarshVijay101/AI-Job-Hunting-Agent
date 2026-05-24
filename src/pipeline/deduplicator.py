import os
from datetime import datetime, timezone
from supabase import create_client, Client
from dotenv import load_dotenv

load_dotenv()


def _get_supabase() -> Client:
    url = os.getenv("SUPABASE_URL")
    key = os.getenv("SUPABASE_SERVICE_ROLE_KEY")
    if not url or not key:
        raise EnvironmentError("SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY not set in .env")
    return create_client(url, key)


def deduplicate(jobs: list[dict]) -> tuple[list[dict], list[dict]]:
    """
    Split jobs into new vs already-seen based on listing_link.
    Increments seen_count and last_seen_at on duplicates in Supabase.
    Returns (new_jobs, duplicate_jobs).
    """
    if not jobs:
        return [], []

    client = _get_supabase()

    incoming_links = [j["listing_link"] for j in jobs if j.get("listing_link")]

    response = (
        client.table("jobs")
        .select("listing_link")
        .in_("listing_link", incoming_links)
        .execute()
    )
    known_links = {row["listing_link"] for row in response.data}

    new_jobs = []
    duplicate_jobs = []
    for job in jobs:
        if job.get("listing_link") in known_links:
            duplicate_jobs.append(job)
        else:
            new_jobs.append(job)

    if duplicate_jobs:
        dup_links = [j["listing_link"] for j in duplicate_jobs]
        now = datetime.now(timezone.utc).isoformat()
        client.rpc("increment_seen_batch", {"p_links": dup_links, "p_now": now}).execute()

    print(f"Dedup: {len(new_jobs)} new, {len(duplicate_jobs)} duplicates")
    return new_jobs, duplicate_jobs
