# Engineering Findings

Discoveries made during review that are not captured in the original SRS or Team 2 handoff docs. Each finding includes impact, evidence, and next-step options.

---

## Finding 1: ATS Scoring Formula Is Calibrated for Technical IC Roles Only

### What We Found
The Python scoring formula in `src/contracts/job_evaluation_contract.py` hardcodes the following weights:

```python
score = (
    tech_stack_score * 0.45
    + seniority_score * 0.30
    + adjusted_domain * 0.15
    + adjusted_clearance * 0.10
)
```

In `practical` mode (the default), a candidate can only reach `QUALIFIED` if **both** conditions are true:
- `computed_ats_score >= 70`
- `tech_stack_score >= 70`

The `tech_stack_score >= 70` check is an unconditional gate. There is no neutralization rule for tech stack comparable to the one that exists for `domain` and `clearance`.

### Impact by Role Type

| Role | Tech Stack Reality | System Outcome |
|---|---|---|
| Software / Backend / Frontend / Full Stack Engineer | Primary requirement | ✅ Correct |
| Data / ML Engineer | Primary requirement | ✅ Correct |
| DevOps / Platform / SRE | Primary requirement | ✅ Correct |
| Solutions / Cloud Architect | Still tech-heavy | ✅ Reasonable |
| Technical Consultant | Mixed | ⚠️ May land AMBIGUOUS when fully qualified |
| Business Analyst | Excel/SQL/BI only — not the job's core | ⚠️ Stuck at AMBIGUOUS, never QUALIFIED |
| Product Manager | Minimal tech stack | ⚠️ Stuck at AMBIGUOUS or DISQUALIFIED |
| Consultant | Soft-skills and domain dominant | ❌ Systematically under-scores |
| Program / Project Manager | Process dominant | ❌ Systematically under-scores |

### Why It Wasn't Caught
The proof layer (`ats_requirement_matches`) is fully job-type agnostic — it scores each requirement by importance and match strength regardless of type. But this proof layer is display-only. It has no influence on the final bucket decision, which uses only the four dimension scores with fixed weights.

### Current Scope (Acceptable for Now)
The SRS `profile.yaml` example lists `Software Engineer`, `Backend Engineer`, `Full Stack Engineer` as `target_roles`. The system is correctly scoped for these. The limitation only matters if a different user type (BA, PM, Consultant) runs the pipeline against their own profile.

### Open Question
> **Should scoring weights be made configurable per role type?**
>
> The hardcoded constants `0.45 / 0.30 / 0.15 / 0.10` and the `tech_stack_score >= 70` bucket gate could be moved into `config/agent.yaml`. This would require no redesign — only extracting constants — and would make the system usable for non-technical roles without any code change.
>
> Example config shape:
> ```yaml
> scoring_weights:
>   tech_stack: 0.45
>   seniority: 0.30
>   domain: 0.15
>   clearance: 0.10
> qualified_gate:
>   min_ats_score: 70
>   min_tech_stack_score: 70   # set to 0 to disable for non-technical roles
> ```
>
> **Decision needed:** Is this in scope for V2, or do we document the supported role types and leave the formula fixed?

---

## Finding 2: Documentation States Wrong Scoring Weights

### What We Found
`docs/bhargav_handoff/03_ATS_ENGINE_DEEP_DIVE.md` states:

> Tech Stack: **55 points**, Seniority: **25 points**, Domain: **10 points**, Clearance: **10 points**

The actual code in `src/contracts/job_evaluation_contract.py` uses:

```python
tech_stack_score  * 0.45   # 45%, not 55%
seniority_score   * 0.30   # 30%, not 25%
adjusted_domain   * 0.15   # 15%, not 10%
adjusted_clearance * 0.10  # 10% — matches
```

The CLAUDE.md written during initial onboarding also repeated the incorrect numbers (now corrected).

### Impact
Low for runtime behavior — the code is correct. But the doc discrepancy means anyone reading the handoff docs will misunderstand how seniority and domain are weighted. Seniority at 30% is significantly more influential than the documented 25%, and domain at 15% (when required) matters more than the documented 10%.

### Resolution
- `docs/bhargav_handoff/03_ATS_ENGINE_DEEP_DIVE.md` — corrected (see update)
- `CLAUDE.md` — corrected
- `FINDINGS.md` — this entry serves as the audit trail

---
