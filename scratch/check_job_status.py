"""Check status of the 5 target jobs + latest evaluations."""
import os, sys
sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
from dotenv import load_dotenv
load_dotenv()
from src.db import get_supabase_client

s = get_supabase_client()
ids = [
    "fa4634e8-b003-4951-9376-022140e927e5",
    "d40f93c4-5c35-4e2e-b192-f9c9e01f1be1",
    "77f6dfd7-2ff4-4f5e-9f0a-035dbb23c613",
    "e93ffd05-79e7-4ac6-b63d-860b4ab1d8d1",
    "785d0857-eb0c-49c7-815e-e642571f00c9",
    "b56aa59e-32a1-41ce-a98d-cad42e8386da",
]

print("=== Job Status ===")
resp = s.table("jobs").select("id,company_name,job_title,agent_status,latest_ats_score,final_bucket").in_("id", ids).execute()
for r in resp.data:
    ats = str(r.get("latest_ats_score") or "n/a")
    bucket = str(r.get("final_bucket") or "n/a")
    status = str(r.get("agent_status") or "?")
    print(f"  {status:>12} | ATS={ats:>5} | {bucket:>13} | {r['company_name']} - {r['job_title']}")

print("\n=== Latest Evaluations ===")
resp2 = s.table("job_evaluations").select("job_id,ats_score,decision,reasoning_summary,is_latest,evaluated_at").in_("job_id", ids).order("evaluated_at", desc=True).limit(12).execute()
for r in resp2.data:
    ts = r["evaluated_at"][:19] if r.get("evaluated_at") else "?"
    summary = (r.get("reasoning_summary") or "")[:100]
    print(f"  {ts} | latest={str(r['is_latest']):>5} | ATS={r['ats_score']:>4} | {r['decision']:>13} | {summary}")
