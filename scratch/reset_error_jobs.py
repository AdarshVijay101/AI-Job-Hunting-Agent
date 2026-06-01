"""Reset jobs with agent_status='error' back to 'pending' for re-evaluation."""
import os, sys
sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
from dotenv import load_dotenv
load_dotenv()
from src.db import get_supabase_client

s = get_supabase_client()

# Find error jobs
resp = s.table("jobs").select("id, company_name, job_title, agent_status").eq("agent_status", "error").execute()
print(f"Found {len(resp.data)} jobs with agent_status='error':")
for r in resp.data:
    print(f"  {r['id']} | {r['company_name']} | {r['job_title']}")

if not resp.data:
    print("Nothing to reset.")
    sys.exit(0)

job_ids = [r["id"] for r in resp.data]

# Reset to pending
s.table("jobs").update({"agent_status": "pending"}).in_("id", job_ids).execute()
print(f"\nReset {len(job_ids)} jobs to agent_status='pending'")
