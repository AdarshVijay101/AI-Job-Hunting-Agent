"""
Full pipeline: fetch → dedup → insert → prefilter
Usage:
  python scripts/run_pipeline.py               # normal run
  python scripts/run_pipeline.py --reprocess   # re-run prefilter on all jobs
"""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

from src.fetch.apify_client import fetch_jobs
from src.pipeline.deduplicator import deduplicate
from src.pipeline.inserter import insert_jobs
from src.pipeline.pre_filter import run_prefilter

reprocess = "--reprocess" in sys.argv

print("=== Job Harvest Pipeline ===\n")

print("[1/4] Fetching from Apify...")
jobs = fetch_jobs()

print("\n[2/4] Deduplicating...")
new_jobs, duplicates = deduplicate(jobs)

print("\n[3/4] Inserting new jobs...")
inserted, errors = insert_jobs(new_jobs)

print("\n[4/4] Running pre-filter...")
counts = run_prefilter(reprocess=reprocess)

print(f"""
=== Run complete ===
  Fetched   : {len(jobs)}
  Duplicates: {len(duplicates)}
  Inserted  : {inserted}
  Pass      : {counts['pass']}
  Ambiguous : {counts['ambiguous']}
  Discard   : {counts['discard']}
  Errors    : {errors + counts['error']}
""")
