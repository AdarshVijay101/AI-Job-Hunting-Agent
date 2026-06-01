"""
ATS Accuracy Audit Mode
Compares OpenClaw ATS decisions against human gold labels.
"""

import os
import sys
import csv
from collections import defaultdict

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
from src.db import get_supabase_client

GOLD_LABELS_PATH = os.path.join(os.path.dirname(__file__), "..", "data", "ats_gold_labels.csv")

def run_accuracy_audit():
    if not os.path.exists(GOLD_LABELS_PATH):
        print(f"Error: Gold labels file not found at {GOLD_LABELS_PATH}")
        sys.exit(1)

    print("=== OpenClaw ATS Accuracy Audit ===")
    
    decision_mode = os.getenv("ATS_DECISION_MODE", "practical").lower()
    print(f"ATS_DECISION_MODE: {decision_mode}")
    print("WARNING: Changing ATS_DECISION_MODE affects new or recomputed evaluations only. Existing job_evaluations are not changed until re-evaluated or recomputed.\n")
    
    supabase = get_supabase_client()
    
    # Load labels
    labels = []
    with open(GOLD_LABELS_PATH, "r", encoding="utf-8") as f:
        reader = csv.DictReader(f)
        for row in reader:
            if not row.get("job_id") or not row.get("human_decision"):
                continue
            labels.append(row)
            
    total = len(labels)
    if total == 0:
        print("No valid labels found in CSV.")
        sys.exit(0)
        
    print(f"Loaded {total} labeled jobs.\n")
    
    # Metrics
    agreement = 0
    tp, fp, fn, tn = 0, 0, 0, 0
    confusion = defaultdict(int)
    
    # Audit details
    mismatches = []
    
    for label in labels:
        job_id = label["job_id"]
        human_dec = label["human_decision"].strip().upper()
        
        # Query v_ats_evaluation_summary (which natively handles is_latest=True per job)
        eval_resp = supabase.table("v_ats_evaluation_summary").select("*").eq("job_id", job_id).execute()
        
        if not eval_resp.data:
            print(f"  [!] Missing evaluation for job {job_id}")
            continue
            
        eval_data = eval_resp.data[0]
        ai_dec = eval_data.get("decision", "").strip().upper()
        ats_score = eval_data.get("ats_score", 0)
        eval_id = eval_data.get("evaluation_id")
        
        confusion[f"Human: {human_dec} | AI: {ai_dec}"] += 1
        
        is_agreement = (human_dec == ai_dec)
        if is_agreement:
            agreement += 1
            
        # Treat QUALIFIED and AMBIGUOUS as "Positive" class for precision/recall
        is_human_pos = human_dec in ("QUALIFIED", "AMBIGUOUS")
        is_ai_pos = ai_dec in ("QUALIFIED", "AMBIGUOUS")
        
        result_type = "UNKNOWN"
        if is_human_pos and is_ai_pos:
            tp += 1
            result_type = "TRUE_POSITIVE"
        elif not is_human_pos and not is_ai_pos:
            tn += 1
            result_type = "TRUE_NEGATIVE"
        elif not is_human_pos and is_ai_pos:
            fp += 1
            result_type = "FALSE_POSITIVE"
        elif is_human_pos and not is_ai_pos:
            fn += 1
            result_type = "FALSE_NEGATIVE"
            
        print(f"Job ID: {job_id}")
        print(f"Role:   {eval_data.get('job_title')} at {eval_data.get('company_name')}")
        print(f"Human:  {human_dec} | AI: {ai_dec} (ATS: {ats_score})")
        print(f"Result: {result_type} (Agreement: {is_agreement})")
        print(f"EvalID: {eval_id}")
        print("-" * 60)
        
        if not is_agreement:
            mismatches.append({
                "job_id": job_id,
                "eval_id": eval_id,
                "eval_data": eval_data,
                "result_type": result_type,
                "human_dec": human_dec,
                "ai_dec": ai_dec
            })

    accuracy = (agreement / total) * 100 if total > 0 else 0
    precision = (tp / (tp + fp)) * 100 if (tp + fp) > 0 else 0
    recall = (tp / (tp + fn)) * 100 if (tp + fn) > 0 else 0
    
    print("\n=== Mismatch Evidence ===")
    if not mismatches:
        print("No mismatches found.")
    else:
        for m in mismatches:
            ed = m["eval_data"]
            result_label = m['result_type']
            if result_label in ("TRUE_POSITIVE", "TRUE_NEGATIVE"):
                result_label = f"{result_label} (Exact label mismatch, but binary match)"
                
            print(f"\n[!] MISMATCH: {result_label} for {ed.get('job_title')} at {ed.get('company_name')}")
            print(f"    Expected: {m['human_dec']} | Predicted: {m['ai_dec']} (Score: {ed.get('ats_score')})")
            print(f"    Hard Gates Failed: {ed.get('hard_gate_failed_rows')}")
            print(f"    Missing Rows: {ed.get('missing_rows')}")
            
            # Fetch missing rows from v_ats_match_proof
            proof_resp = supabase.table("v_ats_match_proof").select("*").eq("evaluation_id", m["eval_id"]).eq("matched", False).execute()
            proof_rows = proof_resp.data
            
            # Sort to prioritize HARD_GATE then REQUIRED
            def importance_weight(r):
                imp = r.get("requirement_importance", "")
                if imp == "HARD_GATE": return 0
                if imp == "REQUIRED": return 1
                if imp == "RESPONSIBILITY": return 2
                if imp == "PREFERRED": return 3
                return 4
                
            proof_rows.sort(key=importance_weight)
            
            print("    Top Proof Reasons for Missing Requirements:")
            for i, pr in enumerate(proof_rows[:5]):
                print(f"      {i+1}. [{pr.get('requirement_importance')}] {pr.get('requirement_text')}")
                print(f"         Strength: {pr.get('match_strength')}")
                print(f"         Explanation: {pr.get('explanation')}")

    print("\n=== Metrics ===")
    print(f"Total labeled jobs : {total}")
    print(f"Agreement count    : {agreement}")
    print(f"Accuracy           : {accuracy:.1f}%")
    print(f"Qualified Precision: {precision:.1f}%")
    print(f"Qualified Recall   : {recall:.1f}%")
    print(f"False Positives    : {fp}")
    print(f"False Negatives    : {fn}")
    
    print("\n--- Confusion Matrix ---")
    for k, v in sorted(confusion.items()):
        print(f"{k:<35} : {v}")
        
    print("\n=== Calibration Recommendation ===")
    if fn > fp:
        print("System is too conservative.")
    elif fp > fn:
        print("System is too lenient.")
    else:
        print("Thresholds are balanced.")

if __name__ == "__main__":
    run_accuracy_audit()
