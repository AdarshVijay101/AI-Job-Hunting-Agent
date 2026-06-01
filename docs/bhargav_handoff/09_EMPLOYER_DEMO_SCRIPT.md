# Employer Demo Script

This script will help you demo the OpenClaw ATS Engine to employers or stakeholders in under 2 minutes.

## 1. The 2-Minute Pitch
*"This is OpenClaw, a fully automated ATS matching engine. Unlike standard AI wrappers that just ask ChatGPT 'is this candidate a fit?', OpenClaw uses a strict, deterministic rules engine. We only use the LLM to extract granular evidence from the job description and the resume. Once that evidence is extracted and validated, our Python backend calculates the exact ATS score and checks for hard constraints like security clearances. This means our scores are 100% reproducible and transparent, and we can prove exactly why a candidate was qualified or disqualified down to the specific sentence in their resume."*

## 2. Command Demo
Show them how the engine runs.

*"Let me show you a dry run of our recompute engine, which lets us adjust our scoring strictness without spending API credits."*

Run this command in the terminal:
```bash
python scripts/recompute_ats_decisions.py --gold-only
```
Explain: *"This instantly recalculates the ATS scores for our labeled dataset using our new 'Practical Mode' rules."*

## 3. Accuracy Audit Demo
Show them the proof in the pudding.

Run this command:
```bash
python scripts/evaluate_ats_accuracy.py
```
Explain: *"This compares our engine's decisions against human-labeled gold standards. As you can see, on our initial smoke test, we're hitting 80% exact bucket accuracy and 100% precision and recall for qualified candidates, meaning we caught every single good candidate without false positives."*

## 4. The Proof Drawer (Database Demo)
Show them the Supabase dashboard (or Bhargav's UI if it's ready).

*"Let's look at the database view that powers our UI."*

Open Supabase and run this query:
```sql
select * from public.v_ats_match_proof limit 10;
```
Explain: *"Instead of a black-box score, we store requirement-level proof. Look at this row: the job required C++, the engine marked it as 'Missing', and here is the exact quote from the job description. The dashboard reads this view to generate a transparent 'Proof Drawer' for every single job."*

## 5. Dashboard Separation
*"Finally, the entire frontend dashboard is completely decoupled from the scoring logic. The frontend just reads these views. This means we can update our backend scoring engine at any time, run the recompute script, and the dashboard instantly reflects the new scores without touching frontend code."*
