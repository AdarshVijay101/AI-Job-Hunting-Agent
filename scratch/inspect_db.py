import os
import sys
from dotenv import load_dotenv

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
from src.db import get_supabase_client

load_dotenv()

def main():
    supabase = get_supabase_client()
    try:
        # Check a sample query from job_evaluations
        res = supabase.table("job_evaluations").select("*").limit(1).execute()
        print("job_evaluations columns:")
        if res.data:
            print(list(res.data[0].keys()))
        else:
            print("No data in job_evaluations, trying to fetch schema info or insert test to see columns")
            # Let's try to select specific columns to check if they exist
            test_cols = ["model_provider", "prompt_version", "raw_llm_response", "parsed_llm_json", 
                         "domain_required", "clearance_required", "hard_disqualifier", "hard_disqualifier_reason",
                         "computed_ats_score", "final_bucket", "llm_claimed_ats_score", "llm_claimed_bucket",
                         "matched_skills", "missing_required_skills", "missing_preferred_skills", "evidence_quotes",
                         "reasoning", "risk_notes", "recommended_next_action", "parse_status", "parse_error"]
            for col in test_cols:
                try:
                    supabase.table("job_evaluations").select(col).limit(1).execute()
                    print(f"Column '{col}' exists")
                except Exception as e:
                    print(f"Column '{col}' DOES NOT exist: {e}")
    except Exception as e:
        print(f"Error querying job_evaluations: {e}")

    try:
        res = supabase.table("jobs").select("*").limit(1).execute()
        print("\njobs columns:")
        if res.data:
            print(list(res.data[0].keys()))
        else:
            print("No data in jobs")
            test_cols = ["ats_score", "decision_bucket", "agent_evaluated", "evaluation_status", "last_evaluated_at", "latest_evaluation_id"]
            for col in test_cols:
                try:
                    supabase.table("jobs").select(col).limit(1).execute()
                    print(f"Column '{col}' exists")
                except Exception as e:
                    print(f"Column '{col}' DOES NOT exist: {e}")
    except Exception as e:
        print(f"Error querying jobs: {e}")

if __name__ == "__main__":
    main()
