import os
import sys
import argparse
import csv
from dotenv import load_dotenv

# Ensure we're in the project root
sys.path.append(os.path.abspath(os.path.join(os.path.dirname(__file__), '..')))

from src.db import get_supabase_client
from src.contracts.job_evaluation_contract import LLMEvaluationResponse, build_computed_evaluation

GOLD_LABELS_PATH = os.path.join(os.path.dirname(__file__), '..', 'data', 'ats_gold_labels.csv')

def load_gold_job_ids():
    job_ids = set()
    if os.path.exists(GOLD_LABELS_PATH):
        with open(GOLD_LABELS_PATH, 'r', encoding='utf-8') as f:
            reader = csv.DictReader(f)
            for row in reader:
                if 'job_id' in row:
                    job_ids.add(row['job_id'])
    return job_ids

def recompute():
    parser = argparse.ArgumentParser(description="Recompute ATS decisions.")
    parser.add_argument("--apply", action="store_true", help="Apply changes to Supabase")
    parser.add_argument("--gold-only", action="store_true", help="Only recompute jobs in gold labels")
    parser.add_argument("--job-id", type=str, help="Only recompute for this job_id")
    args = parser.parse_args()

    load_dotenv()
    supabase = get_supabase_client()
    mode = os.getenv("ATS_DECISION_MODE", "practical").lower()
    
    print(f"=== OpenClaw ATS Recompute Utility ===")
    print(f"Target Mode: ATS_DECISION_MODE={mode}")
    if not args.apply:
        print("Running in DRY RUN mode. No changes will be applied.")
    
    gold_ids = set()
    if args.gold_only:
        gold_ids = load_gold_job_ids()
        print(f"Filtering to {len(gold_ids)} gold-labeled jobs.")
        
    query = (
    supabase.table("job_evaluations")
    .select("id, job_id, decision, hard_gate_found, disqualification_reasons, llm_output")
    .eq("is_latest", True)
)
    
    if args.job_id:
        query = query.eq("job_id", args.job_id)
        
    resp = query.execute()
    evals = resp.data or []

    # Supabase client compatibility: filter null llm_output in Python instead of using .not_()
    evals = [row for row in evals if row.get("llm_output")]
    
    if args.gold_only:
        evals = [e for e in evals if e["job_id"] in gold_ids]
        
    if not evals:
        print("No valid latest evaluations found to recompute.")
        return
        
    print(f"Found {len(evals)} evaluations to recompute.\n")
    
    if args.apply:
        confirm = input("This will update Supabase rows. Continue? Type APPLY to continue: ")
        if confirm != "APPLY":
            print("Aborted.")
            return

    updated = 0
    errors = 0
    
    for eval_row in evals:
        try:
            # Safely validate
            llm_resp = LLMEvaluationResponse.model_validate(eval_row["llm_output"])
            
            computed = build_computed_evaluation(llm_resp, mode=mode)
            
            disqualification_reasons = []
            if computed.hard_disqualifier:
                disqualification_reasons.append("HARD_DISQUALIFIER")
            if computed.sponsorship_conflict:
                disqualification_reasons.append("SPONSORSHIP_CONFLICT")
            if computed.itar_conflict:
                disqualification_reasons.append("ITAR_CONFLICT")
            if computed.computed_ats_score < 55:
                disqualification_reasons.append(f"LOW_ATS_SCORE({computed.computed_ats_score})")
                
            old_decision = eval_row.get("decision")
            new_decision = computed.final_bucket
            old_hard_gate = eval_row.get("hard_gate_found")
            new_hard_gate = computed.hard_disqualifier
            old_reasons = eval_row.get("disqualification_reasons") or []
            new_reasons = disqualification_reasons
            
            changed = (old_decision != new_decision) or (old_hard_gate != new_hard_gate) or (set(old_reasons) != set(new_reasons))
            
            print(f"Eval ID: {eval_row['id']}")
            print(f"Job ID:  {eval_row['job_id']}")
            print(f"  Decision:        {old_decision} -> {new_decision}")
            print(f"  Hard Gate Found: {old_hard_gate} -> {new_hard_gate}")
            print(f"  Disqual Reasons: {old_reasons} -> {new_reasons}")
            print(f"  Changed:         {changed}\n")
            
            if args.apply and changed:
                supabase.table("job_evaluations").update({
                    "decision": new_decision,
                    "hard_gate_found": new_hard_gate,
                    "hard_gate_phrase": computed.hard_disqualifier_reason,
                    "disqualification_reasons": new_reasons,
                }).eq("id", eval_row["id"]).execute()
                
                supabase.table("jobs").update({
                    "final_bucket": new_decision,
                }).eq("id", eval_row["job_id"]).execute()
                
            if changed:
                updated += 1
                
        except Exception as e:
            errors += 1
            print(f"[ERROR] Failed to recompute eval_id={eval_row['id']}: {e}\n")
            
    action = "Updated" if args.apply else "Would update"
    print(f"Recompute complete. {action} {updated} rows ({errors} errors).")

if __name__ == "__main__":
    recompute()
