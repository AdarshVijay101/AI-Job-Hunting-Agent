"""
Phase 2 verification: fetch jobs from Apify and validate the response shape.
Usage: python scripts/test_apify_fetch.py
"""

import sys
import os

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

from src.fetch.apify_client import fetch_jobs

REQUIRED_FIELDS = ["job_title", "company_name", "listing_link"]

jobs = fetch_jobs()

if not jobs:
    print("No jobs returned — check actor input config or Apify run logs.")
    sys.exit(1)

for i, job in enumerate(jobs[:3], 1):
    print(f"\n--- Job {i} ---")
    for key in ["job_title", "company_name", "listing_link", "location", "source", "posted_at"]:
        print(f"  {key:<20}: {job.get(key)}")
    jd = job.get("jd") or ""
    print(f"  {'jd (preview)':<20}: {jd[:200].strip()}...")

missing_counts = {f: 0 for f in REQUIRED_FIELDS}
for job in jobs:
    for f in REQUIRED_FIELDS:
        if not job.get(f):
            missing_counts[f] += 1

print(f"\n--- Field validation ({len(jobs)} jobs) ---")
all_ok = True
for field, count in missing_counts.items():
    status = "OK" if count == 0 else f"MISSING in {count} jobs"
    print(f"  {field:<20}: {status}")
    if count > 0:
        all_ok = False

if all_ok:
    print("\nPhase 2 complete — Apify fetch OK.")
else:
    print("\nSome required fields are missing. Check normalize_item() mapping.")
    sys.exit(1)
