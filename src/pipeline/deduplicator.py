from datetime import datetime, timezone
from src.db import get_supabase_client

_BATCH_SIZE = 100


def deduplicate(jobs: list[dict]) -> tuple[list[dict], list[dict]]:
    if not jobs:
        return [], []

    client = get_supabase_client()
    incoming_links = [j["listing_link"] for j in jobs if j.get("listing_link")]

    known_links: set[str] = set()
    for i in range(0, len(incoming_links), _BATCH_SIZE):
        batch = incoming_links[i : i + _BATCH_SIZE]
        response = (
            client.table("jobs")
            .select("listing_link")
            .in_("listing_link", batch)
            .execute()
        )
        known_links.update(row["listing_link"] for row in response.data)

    new_jobs, duplicate_jobs = [], []
    for job in jobs:
        (duplicate_jobs if job.get("listing_link") in known_links else new_jobs).append(job)

    if duplicate_jobs:
        dup_links = [j["listing_link"] for j in duplicate_jobs]
        now = datetime.now(timezone.utc).isoformat()
        client.rpc("increment_seen_batch", {"p_links": dup_links, "p_now": now}).execute()

    print(f"Dedup: {len(new_jobs)} new, {len(duplicate_jobs)} duplicates")
    return new_jobs, duplicate_jobs
