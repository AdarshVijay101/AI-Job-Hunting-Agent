"""
Phase 5 — TDD tests for pre_filter.apply_prefilter().
Run BEFORE implementing pre_filter.py to confirm red, then green after.
Usage: python scripts/test_pre_filter.py
"""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

from src.pipeline.pre_filter import apply_prefilter

PROFILE = {
    "eligibility": {
        "sponsorship_needed": True,
        "itar_eligible": True,
        "clearance_current": False,
        "clearance_eligible": True,
    }
}

PHRASES = {
    "sponsorship_deny": [
        "no visa sponsorship",
        "cannot sponsor",
        "sponsorship is not available",
    ],
    "itar_restricted": [
        "must comply with ITAR",
        "U.S. Person required",
    ],
    "active_clearance_required": [
        "active TS/SCI required",
        "must currently hold",
        "existing clearance required",
    ],
    "clearance_conditional": [
        "ability to obtain",
        "clearable",
        "TS/SCI preferred",
    ],
}

passed = 0
failed = 0

def check(name, result, expected_decision, expected_agent_status, expected_bucket=None, expected_reason_code=None):
    global passed, failed
    errors = []

    if result["prefilter_decision"] != expected_decision:
        errors.append(f"prefilter_decision: got '{result['prefilter_decision']}', want '{expected_decision}'")
    if result["agent_status"] != expected_agent_status:
        errors.append(f"agent_status: got '{result['agent_status']}', want '{expected_agent_status}'")
    if expected_bucket and result["final_bucket"] != expected_bucket:
        errors.append(f"final_bucket: got '{result['final_bucket']}', want '{expected_bucket}'")
    if expected_reason_code:
        # discard → check prefilter_reasons; ambiguous → check disqualifier_flags
        if result["prefilter_decision"] == "ambiguous":
            codes = [r["reason_code"] for r in result.get("disqualifier_flags", [])]
        else:
            codes = [r["reason_code"] for r in result.get("prefilter_reasons", [])]
        if expected_reason_code not in codes:
            errors.append(f"reason_code '{expected_reason_code}' not in {codes}")

    if errors:
        print(f"  FAIL  {name}")
        for e in errors:
            print(f"        {e}")
        failed += 1
    else:
        print(f"  OK    {name}")
        passed += 1


# Case 1: sponsorship denial phrase → discard
result = apply_prefilter(
    {"jd": "We are hiring! Note: no visa sponsorship is available for this role."},
    PROFILE, PHRASES
)
check("FR-10: sponsorship denial → discard",
      result, "discard", "skipped", "DISQUALIFIED", "SPONSORSHIP_NOT_OFFERED")

# Case 2: active clearance required → discard
result = apply_prefilter(
    {"jd": "Candidate must currently hold an active TS/SCI clearance."},
    PROFILE, PHRASES
)
check("FR-12: active clearance required → discard",
      result, "discard", "skipped", "DISQUALIFIED", "ACTIVE_CLEARANCE_REQUIRED")

# Case 3: conditional clearance → ambiguous
result = apply_prefilter(
    {"jd": "Candidate must have the ability to obtain a TS/SCI clearance."},
    PROFILE, PHRASES
)
check("FR-12: conditional clearance → ambiguous",
      result, "ambiguous", "pending", None, "ACTIVE_CLEARANCE_REQUIRED")

# Case 4: clean job → pass
result = apply_prefilter(
    {"jd": "We are looking for a Software Engineer with Python and AWS experience."},
    PROFILE, PHRASES
)
check("Clean job → pass",
      result, "pass", "pending")

# Case 5: false positive — sponsorship NOT denied
result = apply_prefilter(
    {"jd": "We are an equal opportunity employer. Sponsorship considered on a case by case basis."},
    PROFILE, PHRASES
)
check("FR-10: false positive — sponsorship considered → pass",
      result, "pass", "pending")

# Case 6: FR-11 skipped when itar_eligible = true
result = apply_prefilter(
    {"jd": "This role is subject to ITAR. Must comply with ITAR regulations."},
    PROFILE, PHRASES
)
check("FR-11: skipped when itar_eligible=true → pass",
      result, "pass", "pending")

# Case 7: FR-11 triggers when itar_eligible = false
itar_profile = {**PROFILE, "eligibility": {**PROFILE["eligibility"], "itar_eligible": False, "sponsorship_needed": False}}
result = apply_prefilter(
    {"jd": "This role must comply with ITAR export control requirements."},
    itar_profile, PHRASES
)
check("FR-11: itar_eligible=false → discard",
      result, "discard", "skipped", "DISQUALIFIED", "ITAR_RESTRICTION")

print(f"\n{passed} passed, {failed} failed")
if failed:
    sys.exit(1)
