# OpenClaw Backend Runbook

This document provides instructions on how to operate the OpenClaw ATS Engine.

## Environment Variables

Ensure your `.env` file contains the following configurations for the ATS engine:

```env
ATS_PROOF_LAYER_ENABLED=true
ATS_DECISION_MODE=practical
ANTHROPIC_MAX_TOKENS=12000
```

* `ATS_DECISION_MODE` options: `strict`, `practical` (default), `aggressive`

---

## 1. Running the Full OpenClaw Cycle

To run the entire end-to-end data ingestion and evaluation pipeline, use the orchestrator script:

```bash
python scripts/run_openclaw_cycle.py
```

This will run all configured pipeline stages (Fetch → Deduplicate → Insert → Pre-Filter → Evaluate → Notifications).

---

## 2. ATS Proof Layer Verification

To ensure that the backend proof layer is operating correctly (i.e. valid evaluations retain proof rows, failed evaluations do not leak proof rows):

```bash
python scratch/verify_ats_match_proof.py
```

---

## 3. Recomputing ATS Decisions

If you've changed the `ATS_DECISION_MODE` or underlying Python scoring rules and want to update existing jobs **without** incurring Anthropic API costs, use the recompute utility.

### Dry-Run (Safe, Default)
To preview what will change without modifying the database:

```bash
python scripts/recompute_ats_decisions.py
```

### Dry-Run on Gold Labels Only
To safely preview changes on a targeted set of pre-labeled jobs:

```bash
python scripts/recompute_ats_decisions.py --gold-only
```

### Apply Changes to Database
To permanently write the recomputed values to Supabase:

```bash
python scripts/recompute_ats_decisions.py --apply
```
*(You will be prompted to type `APPLY` to confirm).*

---

## 4. ATS Accuracy Audit

To test the system against the gold labels dataset (`data/ats_gold_labels.csv`) and output detailed mismatch evidence:

```bash
python scripts/evaluate_ats_accuracy.py
```

## Smoke Test Command Sequence

Run this sequence to fully verify the backend health:

```bash
pytest -v
python scripts/run_openclaw_cycle.py
python scratch/verify_ats_match_proof.py
python scripts/recompute_ats_decisions.py --gold-only
python scripts/evaluate_ats_accuracy.py
```
