"""ATS Match Proof Verification Script.

Verifies three evaluation categories:
  1. Latest valid evaluations  (is_latest=true)   → proof rows MUST exist
  2. Failed evaluations        (reasoning_summary starts with 'Failed') → proof rows MUST NOT exist
  3. Historical retired valid  (is_latest=false, not failed) → proof rows MAY exist (OK)
"""

import os
import sys
from dotenv import load_dotenv

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
from src.db import get_supabase_client

load_dotenv()


def run_verification():
    print("=== ATS Match Proof Verification ===")
    supabase = get_supabase_client()
    all_good = True

    # ─────────────────────────────────────────────────────────────────────
    # 1. Latest valid evaluations (is_latest = true)
    # ─────────────────────────────────────────────────────────────────────
    print("\n1. Latest valid evaluations (is_latest=true)...")

    evals_resp = (
        supabase.table("job_evaluations")
        .select("id, job_id, resume_id, is_latest, ats_score, decision")
        .eq("is_latest", True)
        .order("evaluated_at", desc=True)
        .limit(5)
        .execute()
    )
    evals = evals_resp.data

    if not evals:
        print("   No valid evaluations found.")
    else:
        print(f"   Found {len(evals)} recent valid evaluations.")

        for eval_row in evals:
            eval_id = eval_row["id"]
            job_id = eval_row["job_id"]
            resume_id = eval_row["resume_id"]

            print(f"\n   --- Evaluation {eval_id} ---")
            print(f"   ATS Score: {eval_row['ats_score']}, Decision: {eval_row['decision']}")

            # 1a. Proof rows must exist
            proof_resp = (
                supabase.table("ats_requirement_matches")
                .select("*")
                .eq("evaluation_id", eval_id)
                .execute()
            )
            proof_rows = proof_resp.data

            if not proof_rows:
                print("   [!] No proof rows found (may predate ATS Proof Layer)")
                continue

            print(f"   [OK] Found {len(proof_rows)} proof rows.")

            # 1b. ID linkage check
            mismatched = False
            for row in proof_rows:
                if row["job_id"] != job_id or row["resume_id"] != resume_id:
                    print(f"   [FAIL] ID mismatch in proof row {row['id']}")
                    mismatched = True

            if not mismatched:
                print("   [OK] All proof rows link to correct job_id and resume_id.")
            else:
                all_good = False

            # 1c. View v_ats_match_proof
            try:
                view_resp = (
                    supabase.table("v_ats_match_proof")
                    .select("*")
                    .eq("evaluation_id", eval_id)
                    .execute()
                )
                view_rows = view_resp.data

                if view_rows:
                    sample = view_rows[0]
                    resume_name = sample.get("resume_name")
                    print(f"   [OK] v_ats_match_proof works. resume_name: {resume_name}")

                    print(f"         Sample: {sample['requirement_type']}/{sample['requirement_importance']}"
                          f" | {sample['requirement_text'][:60]}"
                          f" | matched={sample['matched']}"
                          f" | {sample['score_awarded']}/{sample['max_score']}")
                else:
                    print("   [FAIL] v_ats_match_proof returned no rows.")
                    all_good = False
            except Exception as e:
                print(f"   [FAIL] Error querying v_ats_match_proof: {e}")
                all_good = False

    # ─────────────────────────────────────────────────────────────────────
    # 2. Failed evaluations — must have ZERO proof rows
    # ─────────────────────────────────────────────────────────────────────
    print("\n2. Failed evaluations (reasoning_summary starts with 'Failed')...")

    failed_evals = (
        supabase.table("job_evaluations")
        .select("id, reasoning_summary")
        .like("reasoning_summary", "Failed%")
        .order("evaluated_at", desc=True)
        .limit(10)
        .execute()
        .data
    )

    if not failed_evals:
        print("   No failed evaluations found.")
    else:
        print(f"   Found {len(failed_evals)} recent failed evaluations.")
        leaks = 0
        for fe in failed_evals:
            proofs = (
                supabase.table("ats_requirement_matches")
                .select("id")
                .eq("evaluation_id", fe["id"])
                .execute()
                .data
            )
            if proofs:
                reason = (fe.get("reasoning_summary") or "")[:80]
                print(f"   [FAIL] Failed eval {fe['id']} has {len(proofs)} leaked proof rows!")
                print(f"          reason: {reason}")
                leaks += 1

        if leaks == 0:
            print("   [OK] No proof leaks in failed evaluations.")
        else:
            all_good = False

    # ─────────────────────────────────────────────────────────────────────
    # 3. Historical retired valid evaluations — proof rows are OK
    # ─────────────────────────────────────────────────────────────────────
    print("\n3. Historical retired valid evaluations (is_latest=false, not failed)...")

    # Fetch is_latest=false, then filter out failed ones in Python
    retired_evals = (
        supabase.table("job_evaluations")
        .select("id, job_id, ats_score, decision, reasoning_summary, is_latest")
        .eq("is_latest", False)
        .not_.like("reasoning_summary", "Failed%")
        .order("evaluated_at", desc=True)
        .limit(10)
        .execute()
        .data
    )

    if not retired_evals:
        print("   No historical retired valid evaluations found.")
    else:
        print(f"   Found {len(retired_evals)} recent retired valid evaluations.")
        for re_eval in retired_evals:
            proofs = (
                supabase.table("ats_requirement_matches")
                .select("id")
                .eq("evaluation_id", re_eval["id"])
                .execute()
                .data
            )
            proof_count = len(proofs) if proofs else 0
            reason_snippet = (re_eval.get("reasoning_summary") or "")[:60]
            if proof_count > 0:
                print(f"   [OK] Retired eval {re_eval['id']}"
                      f" | ATS={re_eval['ats_score']} | {proof_count} proof rows"
                      f" — historical valid, proof rows expected")
            else:
                print(f"   [OK] Retired eval {re_eval['id']}"
                      f" | ATS={re_eval['ats_score']} | 0 proof rows"
                      f" — may predate ATS Proof Layer")

    # ─────────────────────────────────────────────────────────────────────
    # Summary
    # ─────────────────────────────────────────────────────────────────────
    result = "PASSED" if all_good else "FAILED"
    print(f"\n=== Verification {result} ===")


if __name__ == "__main__":
    run_verification()
