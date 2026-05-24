"""
Verify Supabase connection and confirm Phase 1 schema is in place.
Usage: python scripts/test_db_connection.py
"""

import os
import sys
from dotenv import load_dotenv
from supabase import create_client

load_dotenv()

SUPABASE_URL = os.getenv("SUPABASE_URL")
SUPABASE_SERVICE_ROLE_KEY = os.getenv("SUPABASE_SERVICE_ROLE_KEY")

if not SUPABASE_URL or not SUPABASE_SERVICE_ROLE_KEY:
    print("ERROR: SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY not set in .env")
    sys.exit(1)

client = create_client(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY)

checks = [
    ("jobs table",                  lambda: client.table("jobs").select("id").limit(1).execute()),
    ("resume_versions table",       lambda: client.table("resume_versions").select("id").limit(1).execute()),
    ("v_openclaw_pending_jobs view", lambda: client.from_("v_openclaw_pending_jobs").select("id").limit(1).execute()),
]

all_passed = True
for name, check in checks:
    try:
        check()
        print(f"  OK  {name}")
    except Exception as e:
        print(f"  FAIL  {name}: {e}")
        all_passed = False

if all_passed:
    print("\nPhase 1 complete — Supabase connection OK, all tables and views present.")
else:
    print("\nSome checks failed. Run sql_migrations/schema_preprocessing.sql in the Supabase SQL editor first.")
    sys.exit(1)
