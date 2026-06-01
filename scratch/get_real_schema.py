import os
import sys
import json
from dotenv import load_dotenv

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
from src.db import get_supabase_client

load_dotenv()
supabase = get_supabase_client()

# Try to get column names directly from the REST API by fetching 1 row
print("--- JOBS TABLE COLUMNS ---")
jobs_res = supabase.table("jobs").select("*").limit(1).execute()
if jobs_res.data:
    print(json.dumps(list(jobs_res.data[0].keys()), indent=2))
else:
    print("No rows found in jobs, cannot infer schema via REST.")

print("\n--- JOB EVALUATIONS TABLE COLUMNS ---")
evals_res = supabase.table("job_evaluations").select("*").limit(1).execute()
if evals_res.data:
    print(json.dumps(list(evals_res.data[0].keys()), indent=2))
else:
    print("No rows found in job_evaluations, cannot infer schema via REST.")
