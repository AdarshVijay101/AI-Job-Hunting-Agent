# ATS Evaluation Bugs

Bugs identified after running the pipeline with a real OPT/STEM OPT account. All three affect evaluation correctness and have confirmed root causes.

---

## Bug 1 — Sponsorship conflict assumed without JD evidence

**Severity:** Critical  
**Scope:** 14 jobs affected in initial run  
**Status:** Open

### Observed behavior

Jobs where the JD contains no sponsorship language are being disqualified with `sponsorship_conflict = true`. The LLM's own explanation admits the conflict was "not explicitly stated in the JD" — it inferred company policy from general knowledge.

### Root cause

The system prompt does not explicitly forbid the LLM from assuming sponsorship policy when the JD is silent. The LLM defaults to conservative inference ("most US companies don't sponsor OPT") rather than evidence-only reasoning.

### Impact

`decide_final_bucket()` in `job_evaluation_contract.py` (line 335) short-circuits to `DISQUALIFIED` when `sponsorship_conflict = true`, regardless of the ATS score:

```python
if sponsorship_conflict or itar_conflict or ...:
    return "DISQUALIFIED"
```

This runs **before** the score thresholds are checked, so even a 90-point job is disqualified if the flag is wrongly set.

### Fix

Add an explicit rule to `build_system_prompt()` in `src/orchestration/pipeline_orchestrator.py`:

> *"If the JD contains no sponsorship-related language whatsoever — no phrases like 'no sponsorship', 'US citizens only', 'no OPT', 'no STEM OPT', 'must be authorized to work' — you MUST set `sponsorship_conflict: false`. Never infer a company's sponsorship policy from general knowledge. Only set `sponsorship_conflict: true` when the JD explicitly contains disqualifying language."*

---

## Bug 2 — Ford job DISQUALIFIED at 81.0 (caused by Bug 1)

**Severity:** Critical  
**Scope:** 1 confirmed job; any job where Bug 1 fires on a high-scoring evaluation  
**Status:** Open — will be resolved by fixing Bug 1

### Observed behavior

Ford job returned `ats_score = 81.0`, `hard_gate_found = false`, `hard_gate_phrase = null`, yet `decision = DISQUALIFIED`. All proof rows showed EXACT matches on hard gate requirements (Java, Cloud-native, Work Authorization).

### Investigation

Querying `job_evaluations` directly:

```sql
SELECT hard_gate_found, hard_gate_phrase, ats_score, decision
FROM job_evaluations
WHERE job_id = '<ford-job-id>' AND is_latest = true;
-- Result: false | null | 81.00 | DISQUALIFIED
```

`hard_gate_found = false` ruled out a hard gate trigger. With `ats_score = 81` and no hard gate, the only code path that produces `DISQUALIFIED` in `decide_final_bucket()` is the `sponsorship_conflict or itar_conflict` branch (line 335) — confirmed by the score being above all bucket thresholds.

### Root cause

Same as Bug 1. The LLM set `sponsorship_conflict: true` for the Ford job. Python stored `decision = DISQUALIFIED` because the sponsorship branch fires before score evaluation. The `hard_gate_found` column reflects `true_hard_gate_failed` (which was correctly `false`), but `sponsorship_conflict` is a separate flag with its own early-exit path.

### Fix

Fixing Bug 1 fixes this automatically. No separate code change needed.

---

## Bug 3 — ANYWHERE_US candidate penalized for company's lack of relocation assistance

**Severity:** High  
**Scope:** Any job where the JD says "no relocation assistance" and candidate has `ANYWHERE_US` preference  
**Status:** Open

### Observed behavior

Candidate has `relocation_preference: ANYWHERE_US`. A job JD states the role is onsite in CO/MA and offers no relocation assistance. The LLM assigned `location_score = 0/10`, treating the absence of company relocation benefits as a candidate location conflict.

### Root cause

The system prompt rule for ANYWHERE_US says "never flag onsite roles in other states as a conflict." But the LLM is interpreting "no relocation assistance" as a reason to penalize — confusing a company's benefits policy with a candidate's ability or willingness to relocate.

ANYWHERE_US means the candidate will relocate at their own expense. The company not offering relocation money is irrelevant to whether the candidate can fulfill the role's location requirement.

### Impact

Jobs the candidate is fully willing and able to take get a location penalty, pulling down the overall ATS score and potentially pushing the evaluation from QUALIFIED to AMBIGUOUS.

### Fix

Strengthen the ANYWHERE_US rule in `build_system_prompt()`:

> *"ANYWHERE_US means the candidate will relocate at their own expense. 'No relocation assistance' or 'relocation not provided' is a company benefits policy — it is NOT a candidate location constraint. Do NOT penalize location score for ANYWHERE_US candidates when the only issue is the company not offering relocation assistance. Only penalize if the JD requires the candidate to already reside within commuting distance and the candidate cannot meet that requirement regardless of willingness to relocate."*

---

## Summary Table

| # | Bug | Root cause layer | Fix layer | Linked to |
|---|-----|-----------------|-----------|-----------|
| 1 | Sponsorship assumed from general knowledge | LLM system prompt | System prompt | Bug 2 |
| 2 | Ford 81.0 → DISQUALIFIED | LLM flags `sponsorship_conflict: true` → Python short-circuits | Resolved by fixing Bug 1 | Bug 1 |
| 3 | ANYWHERE_US penalized for no relocation assistance | LLM misreads company policy as candidate constraint | System prompt | — |

---

## Files to change

| File | Change |
|------|--------|
| `src/orchestration/pipeline_orchestrator.py` | `build_system_prompt()` — add sponsorship evidence rule (Bug 1) |
| `src/orchestration/pipeline_orchestrator.py` | `build_system_prompt()` — strengthen ANYWHERE_US rule (Bug 3) |

Bug 2 requires no separate file change.
