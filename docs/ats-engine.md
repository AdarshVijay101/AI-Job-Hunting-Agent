# ATS Engine Deep Dive

This document explains the inner workings of the ATS engine. This is crucial for understanding how the backend calculates the values that the dashboard displays.

## 1. LLM as an Extractor, Not a Decider
The LLM (the configured LLM provider/model) **does not** decide the final ATS score or the final decision bucket (`QUALIFIED`, `DISQUALIFIED`). The LLM is strictly used as an NLP extraction tool. It reads the Job Description and the Resume, identifies the requirements, and outputs a structured JSON array of matches and misses with exact quotes from the text as evidence.

## 2. Pydantic Validation
The LLM's raw JSON output is passed into a strict Pydantic model (`LLMEvaluationResponse`). 
* If the LLM returns invalid JSON, missing fields, or incorrect data types, Pydantic throws a validation error.
* The backend catches this, logs the evaluation as `failed` (saving the raw output for debugging), and **prevents** any corrupted data from reaching the dashboard views.

### Requirement Field Sanitizer
Before Pydantic validation runs, the orchestrator applies a silent sanitizer to the LLM's requirement match objects. LLMs occasionally confuse the `requirement_type` field (which should be `tech_stack`, `seniority`, `domain`, or `clearance`) with the `requirement_importance` field (which should be `HARD_GATE`, `REQUIRED`, `PREFERRED`, or `RESPONSIBILITY`). The sanitizer detects when an importance-level value appears in the type field and swaps them into the correct fields automatically. This happens silently — no error is raised and no evaluation is marked failed. The fix is applied in `src/contracts/job_evaluation_contract.py` before the Pydantic model is instantiated.

## 3. Deterministic Python Scoring
The validated JSON evidence is passed into our Python rules engine (`src/contracts/job_evaluation_contract.py`). The Python engine calculates the actual scores.

### Score Breakdown
The ATS score is a weighted sum of four dimension scores (each 0–100), computed entirely in Python:

```python
score = (
    tech_stack_score  * 0.45
    + seniority_score * 0.30
    + adjusted_domain * 0.15
    + adjusted_clearance * 0.10
)
```

| Dimension | Weight | Notes |
|---|---|---|
| Tech Stack | **45%** | Frameworks, languages, tools |
| Seniority | **30%** | Years of experience, leadership |
| Domain | **15%** | Industry experience |
| Clearance | **10%** | Security clearance |

**Neutral substitution:** If `domain_required = false`, domain is substituted with 70 (not the LLM's score) so the candidate isn't penalized for a requirement that doesn't exist. Same applies to clearance. Tech stack and seniority have no such neutralization — they always use the LLM's score at full weight.

> **Note:** An earlier version of this doc stated weights of 55/25/10/10. Those were incorrect. The actual code weights above are the source of truth. See `FINDINGS.md` — Finding 2 for the audit trail.

## 4. ATS Decision Modes
The Python engine evaluates the total ATS score and extracted evidence using the active `ATS_DECISION_MODE`. The current default mode is **`practical`**.

* **Strict**: Any required skill gap or years-of-experience gap forces an automatic `DISQUALIFIED`.
* **Practical (Active Default)**: Forgives minor gaps. Years-of-experience gaps or missing preferred/single skills only reduce the score; they do not automatically trigger a hard disqualification.
* **Aggressive**: Heavily favors the candidate. Lower thresholds for `AMBIGUOUS`.

## 5. Decision Buckets
Based on the ATS score and the Hard Gate logic, the Python engine assigns one of three buckets:
* **`QUALIFIED`**: Strong skill match, no hard gate failure, ATS score >= 70.
* **`AMBIGUOUS`**: Some required gaps, transferable skills exist, ATS score 40–69, no hard gate failure.
* **`DISQUALIFIED`**: True hard gate failed, or ATS score < 40, or core skill family completely missing.

### Practical Mode: Transferable Rescue Rule
In `practical` mode, there is a secondary rule that can promote a borderline job from the 40–55 score range up to `AMBIGUOUS` even if the raw ATS score alone would suggest `DISQUALIFIED`. If the engine detects **3 or more REQUIRED or RESPONSIBILITY matches** in the proof layer, it treats the candidate as having meaningful transferable overlap and assigns `AMBIGUOUS` rather than `DISQUALIFIED`. This prevents the system from being overly harsh on candidates who partially match a complex role. Jobs scoring above 55 or below 40 are not affected by this rule.

## 6. Hard-Gate Logic
The LLM will sometimes flag a `hard_disqualifier` boolean if it thinks the candidate lacks a skill. In `practical` mode, the Python engine intercepts this.
* **True Hard Gates**: Missing active security clearance, ITAR/Citizenship issues, work authorization conflicts, mandatory onsite with no relocation, missing mandatory degrees/licenses. If the Python engine detects these, it sets `computed.hard_disqualifier = True` and forces `DISQUALIFIED`.
* **Forgiven Gaps**: Years of experience gaps, missing preferred skills. The Python engine ignores the LLM's hard disqualifier for these, reducing the score instead.

## 7. ATS Proof Rows
As the final step, the Python engine explodes the validated JSON requirements into individual, granular rows. These are saved to `ats_requirement_matches`, which power the `v_ats_match_proof` view you use in the dashboard to show exactly why a score was awarded.
