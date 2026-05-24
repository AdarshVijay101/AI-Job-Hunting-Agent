"""
Phase 4 verification: run fetch → dedup → preprocess → insert on a live batch.
Usage: python scripts/test_preprocessing.py
"""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

from src.fetch.apify_client import fetch_jobs
from src.pipeline.deduplicator import deduplicate
from src.pipeline.inserter import insert_jobs
from src.pipeline.html_stripper import strip_html, looks_like_html
from dotenv import load_dotenv
from supabase import create_client

load_dotenv()

# --- Unit check: html_stripper ---
sample_html = "<p>Hello <b>world</b></p><br/><ul><li>Item 1</li><li>Item 2</li></ul>"
stripped = strip_html(sample_html)
assert stripped is not None
assert "<" not in stripped, "HTML tags still present after stripping"
assert "Hello world" in stripped
print(f"html_stripper OK: '{stripped[:60]}'")

# --- Full pipeline: fetch → dedup → insert ---
print("\nFetching from Apify...")
jobs = fetch_jobs()

print("Running dedup...")
new_jobs, duplicates = deduplicate(jobs)

print("Inserting new jobs...")
inserted, errors = insert_jobs(new_jobs)

# --- Verify rows in DB ---
client = create_client(os.getenv("SUPABASE_URL"), os.getenv("SUPABASE_SERVICE_ROLE_KEY"))
rows = client.table("jobs").select("id, company_name, job_title, location, jd, prefilter_decision, agent_status").eq("prefilter_decision", "not_run").execute()

print(f"\nRows in DB with prefilter_decision='not_run': {len(rows.data)}")
for row in rows.data[:3]:
    jd_preview = (row.get("jd") or "")[:80].replace("\n", " ")
    has_html = looks_like_html(row.get("jd") or "")
    print(f"  [{row['company_name']}] {row['job_title']}")
    print(f"    location : {row['location']}")
    print(f"    jd       : {jd_preview}...")
    print(f"    html?    : {has_html}  | prefilter: {row['prefilter_decision']} | agent: {row['agent_status']}")

assert errors == 0, f"{errors} insert errors — check logs above"
assert all(not looks_like_html(r.get("jd") or "") for r in rows.data), "HTML found in jd column"
print("\nPhase 4 complete — preprocessing and insert OK.")
