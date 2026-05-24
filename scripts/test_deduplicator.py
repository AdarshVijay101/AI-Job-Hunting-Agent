"""
Phase 3 verification: test deduplication logic against Supabase.
Inserts a dummy job, runs dedup with a batch that includes it, confirms
seen_count increments and the duplicate is not in new_jobs.
Usage: python scripts/test_deduplicator.py
"""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

from dotenv import load_dotenv
from supabase import create_client
from src.pipeline.deduplicator import deduplicate

load_dotenv()

client = create_client(os.getenv("SUPABASE_URL"), os.getenv("SUPABASE_SERVICE_ROLE_KEY"))

DUMMY_LINK = "https://test.myworkdayjobs.com/test/dedup-test-job"

# Clean up any leftover from a previous run
client.table("jobs").delete().eq("listing_link", DUMMY_LINK).execute()

# Insert dummy row
client.table("jobs").insert({
    "company_name": "Test Corp",
    "job_title":    "Dedup Test Engineer",
    "listing_link": DUMMY_LINK,
}).execute()

# Confirm it's in the DB
row = client.table("jobs").select("listing_link, seen_count").eq("listing_link", DUMMY_LINK).execute()
assert row.data, "Dummy row not found after insert"
initial_seen = row.data[0]["seen_count"]
print(f"Inserted dummy row (seen_count={initial_seen})")

# Run dedup with a batch containing the known link plus a genuinely new one
batch = [
    {"listing_link": DUMMY_LINK,                                      "job_title": "Dedup Test Engineer", "company_name": "Test Corp"},
    {"listing_link": "https://new.myworkdayjobs.com/test/brand-new",  "job_title": "New Job",             "company_name": "New Corp"},
]

new_jobs, duplicate_jobs = deduplicate(batch)

# Verify split
assert len(new_jobs) == 1,       f"Expected 1 new job, got {len(new_jobs)}"
assert len(duplicate_jobs) == 1, f"Expected 1 duplicate, got {len(duplicate_jobs)}"
assert new_jobs[0]["listing_link"] != DUMMY_LINK, "Duplicate appeared in new_jobs"
print(f"Split correct: {len(new_jobs)} new, {len(duplicate_jobs)} duplicate")

# Verify seen_count incremented
updated = client.table("jobs").select("seen_count").eq("listing_link", DUMMY_LINK).execute()
new_seen = updated.data[0]["seen_count"]
assert new_seen == initial_seen + 1, f"seen_count should be {initial_seen + 1}, got {new_seen}"
print(f"seen_count incremented: {initial_seen} → {new_seen}")

# Clean up
client.table("jobs").delete().eq("listing_link", DUMMY_LINK).execute()
print("\nPhase 3 complete — deduplicator OK.")
