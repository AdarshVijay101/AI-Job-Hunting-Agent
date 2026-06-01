import os
import sys
from dotenv import load_dotenv

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

from src.db import get_supabase_client

load_dotenv()
supabase = get_supabase_client()

checks = {
    "job_evaluations": [
        "id",
        "job_id",
        "resume_id",
        "agent_run_id",
        "model_name",
        "ats_score",
        "decision",
        "confidence",
        "tech_stack_score",
        "seniority_score",
        "domain_score",
        "clearance_score",
        "overall_fit_score",
        "matched_required_skills",
        "missing_required_skills",
        "matched_preferred_skills",
        "missing_preferred_skills",
        "hard_gate_found",
        "hard_gate_phrase",
        "risk_flags",
        "disqualification_reasons",
        "reasoning_summary",
        "recommendation",
        "top_strengths",
        "top_gaps",
        "llm_output",
        "is_latest",
        "evaluated_at",
    ],
    "jobs": [
        "id",
        "job_id",
        "source",
        "company_name",
        "job_title",
        "listing_link",
        "location",
        "posted_at",
        "jd",
        "prefilter_decision",
        "prefilter_reasons",
        "disqualifier_flags",
        "agent_status",
        "final_bucket",
        "latest_ats_score",
        "latest_evaluated_at",
        "is_bookmarked",
        "notes",
        "date_added",
        "last_seen_at",
        "seen_count",
    ],
}

all_ok = True

for table_name, columns in checks.items():
    print(f"\nChecking '{table_name}' schema...")

    for column in columns:
        try:
            supabase.table(table_name).select(column).limit(1).execute()
            print(f"✅ {table_name}.{column} exists")
        except Exception as e:
            all_ok = False
            print(f"❌ {table_name}.{column} missing or inaccessible: {e}")

if all_ok:
    print("\n✅ Schema verification passed. Existing Supabase schema is compatible.")
else:
    print("\n❌ Schema verification failed. Do NOT run migration automatically. Fix code/schema mapping first.")
    sys.exit(1)
