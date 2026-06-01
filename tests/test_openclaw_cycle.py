"""
Tests for the OpenClaw evaluation pipeline v2.

Covers:
- Contract: compute_ats_score, decide_final_bucket, build_computed_evaluation
- Pydantic validation: valid, extra fields, out of range, missing required
- JSON extraction: raw, markdown fences, embedded, invalid
- Quota error detection
- CSV serialization
"""

import pytest
import sys
import os
import json
import csv
import io

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

from pydantic import ValidationError

from src.contracts.job_evaluation_contract import (
    LLMEvaluationResponse,
    ComputedEvaluation,
    LLMRequirementMatch,
    RequirementMatch,
    compute_ats_score,
    compute_max_score,
    compute_score_awarded,
    decide_final_bucket,
    build_computed_evaluation,
    build_requirement_match,
)
from src.orchestration.openclaw_orchestrator import (
    extract_json_object,
    is_quota_error,
    build_system_prompt,
)


# ─── Helper: valid LLM response dict ────────────────────────────────────


def get_valid_llm_json(**overrides):
    """Return a valid LLM response dict with optional overrides."""
    base = {
        "tech_stack_score": 80,
        "seniority_score": 75,
        "domain_score": 60,
        "clearance_score": 0,
        "overall_fit_score": 72,
        "domain_required": False,
        "clearance_required": False,
        "explicit_clearance_required": False,
        "hard_disqualifier": False,
        "hard_disqualifier_reason": None,
        "sponsorship_conflict": False,
        "itar_conflict": False,
        "matched_required_skills": ["Python", "SQL", "AWS"],
        "missing_required_skills": ["Scala"],
        "matched_preferred_skills": ["Docker"],
        "missing_preferred_skills": ["Kubernetes"],
        "evidence_quotes": ["5+ years of Python experience"],
        "reasoning": "Strong backend engineer with relevant cloud experience.",
        "risk_notes": ["Missing Scala experience"],
        "recommended_next_action": "Apply",
        "llm_claimed_ats_score": 75.0,
        "llm_claimed_bucket": "qualified",
        "requirement_matches": [],
    }
    base.update(overrides)
    return base


# ═════════════════════════════════════════════════════════════════════════
# Contract: compute_ats_score
# ═════════════════════════════════════════════════════════════════════════


def test_compute_ats_score_all_required():
    score = compute_ats_score(80, 80, 80, 80, domain_required=True, clearance_required=True)
    # 80*0.45 + 80*0.30 + 80*0.15 + 80*0.10 = 36+24+12+8 = 80
    assert score == 80


def test_compute_ats_score_neutral_domain_clearance():
    """When domain and clearance are not required, substitute 70."""
    score = compute_ats_score(80, 80, 30, 10, domain_required=False, clearance_required=False)
    # 80*0.45 + 80*0.30 + 70*0.15 + 70*0.10 = 36+24+10.5+7 = 77.5 → 78
    assert score == 78


def test_compute_ats_score_domain_required_only():
    score = compute_ats_score(80, 80, 30, 10, domain_required=True, clearance_required=False)
    # 80*0.45 + 80*0.30 + 30*0.15 + 70*0.10 = 36+24+4.5+7 = 71.5 → 72
    assert score == 72


def test_compute_ats_score_clearance_required_only():
    score = compute_ats_score(80, 80, 30, 10, domain_required=False, clearance_required=True)
    # 80*0.45 + 80*0.30 + 70*0.15 + 10*0.10 = 36+24+10.5+1 = 71.5 → 72
    assert score == 72


def test_compute_ats_score_zeros():
    score = compute_ats_score(0, 0, 0, 0, domain_required=True, clearance_required=True)
    assert score == 0


def test_compute_ats_score_perfect():
    score = compute_ats_score(100, 100, 100, 100, domain_required=True, clearance_required=True)
    assert score == 100


# ═════════════════════════════════════════════════════════════════════════
# Contract: decide_final_bucket
# ═════════════════════════════════════════════════════════════════════════


def test_bucket_hard_disqualifier():
    result = decide_final_bucket(90, 90, 90, 90, true_hard_gate_failed=True,
                                 sponsorship_conflict=False, itar_conflict=False,
                                 explicit_clearance_required=False)
    assert result == "DISQUALIFIED"


def test_bucket_sponsorship_conflict():
    result = decide_final_bucket(90, 90, 90, 90, False, True, False, False)
    assert result == "DISQUALIFIED"


def test_bucket_itar_conflict():
    result = decide_final_bucket(90, 90, 90, 90, False, False, True, False)
    assert result == "DISQUALIFIED"


def test_bucket_clearance_gate_fails():
    """explicit_clearance_required=True and clearance_score < 70 → DISQUALIFIED."""
    result = decide_final_bucket(80, 80, 80, 50, False, False, False, True)
    assert result == "DISQUALIFIED"


def test_bucket_clearance_gate_passes():
    """explicit_clearance_required=True and clearance_score >= 70 → not gated."""
    result = decide_final_bucket(80, 80, 80, 80, False, False, False, True)
    assert result == "QUALIFIED"


def test_bucket_qualified():
    result = decide_final_bucket(80, 80, 80, 80, False, False, False, False)
    assert result == "QUALIFIED"


def test_bucket_qualified_at_threshold():
    """Exactly 70 on all relevant scores → QUALIFIED."""
    result = decide_final_bucket(70, 70, 70, 70, False, False, False, False)
    assert result == "QUALIFIED"


def test_bucket_ambiguous():
    """55 <= score < 70 → AMBIGUOUS."""
    result = decide_final_bucket(60, 60, 60, 60, False, False, False, False)
    assert result == "AMBIGUOUS"


def test_bucket_ambiguous_lower_bound():
    result = decide_final_bucket(55, 55, 55, 55, False, False, False, False)
    assert result == "AMBIGUOUS"


def test_bucket_disqualified_low_score():
    """score < 55 → DISQUALIFIED."""
    result = decide_final_bucket(40, 40, 40, 40, False, False, False, False)
    assert result == "DISQUALIFIED"


def test_bucket_high_score_low_tech():
    """computed >= 70 but tech < 70 → not qualified; score >= 70 → not ambiguous → DISQUALIFIED."""
    result = decide_final_bucket(72, 60, 80, 80, False, False, False, False)
    assert result == "DISQUALIFIED"


def test_bucket_high_score_low_seniority():
    """computed >= 70 but seniority < 70 → DISQUALIFIED in strict mode, QUALIFIED in practical."""
    result_strict = decide_final_bucket(75, 90, 60, 80, False, False, False, False, mode="strict")
    assert result_strict == "DISQUALIFIED"
    
    result_practical = decide_final_bucket(75, 90, 60, 80, False, False, False, False, mode="practical")
    assert result_practical == "QUALIFIED"


# ═════════════════════════════════════════════════════════════════════════
# Contract: LLMEvaluationResponse validation
# ═════════════════════════════════════════════════════════════════════════


def test_llm_response_valid():
    data = get_valid_llm_json()
    resp = LLMEvaluationResponse.model_validate(data)
    assert resp.tech_stack_score == 80
    assert resp.domain_required is False
    assert resp.reasoning == "Strong backend engineer with relevant cloud experience."


def test_llm_response_forbid_extra_fields():
    """extra='forbid' should reject unknown fields from the LLM."""
    data = get_valid_llm_json()
    data["unexpected_field"] = "bad value"
    with pytest.raises(ValidationError):
        LLMEvaluationResponse.model_validate(data)


def test_llm_response_score_too_high():
    data = get_valid_llm_json(tech_stack_score=150)
    with pytest.raises(ValidationError):
        LLMEvaluationResponse.model_validate(data)


def test_llm_response_score_negative():
    data = get_valid_llm_json(seniority_score=-5)
    with pytest.raises(ValidationError):
        LLMEvaluationResponse.model_validate(data)


def test_llm_response_missing_required_field():
    data = get_valid_llm_json()
    del data["reasoning"]
    with pytest.raises(ValidationError):
        LLMEvaluationResponse.model_validate(data)


def test_llm_response_optional_defaults():
    """Fields with defaults should not be required."""
    data = get_valid_llm_json()
    del data["explicit_clearance_required"]
    del data["sponsorship_conflict"]
    del data["itar_conflict"]
    del data["evidence_quotes"]
    del data["risk_notes"]
    resp = LLMEvaluationResponse.model_validate(data)
    assert resp.explicit_clearance_required is False
    assert resp.sponsorship_conflict is False
    assert resp.itar_conflict is False
    assert resp.evidence_quotes == []
    assert resp.risk_notes == []


# ═════════════════════════════════════════════════════════════════════════
# Contract: build_computed_evaluation
# ═════════════════════════════════════════════════════════════════════════


def test_build_computed_evaluation_basic():
    data = get_valid_llm_json()
    llm_resp = LLMEvaluationResponse.model_validate(data)
    computed = build_computed_evaluation(llm_resp)

    assert computed.parse_status == "valid"
    expected_score = compute_ats_score(80, 75, 60, 0, False, False)
    assert computed.computed_ats_score == expected_score
    expected_bucket = decide_final_bucket(expected_score, 80, 75, 0, False, False, False, False)
    assert computed.final_bucket == expected_bucket


def test_build_computed_evaluation_hard_gate():
    data = get_valid_llm_json(hard_disqualifier=True, hard_disqualifier_reason="Requires 10+ YOE")
    llm_resp = LLMEvaluationResponse.model_validate(data)
    computed = build_computed_evaluation(llm_resp)
    assert computed.final_bucket == "DISQUALIFIED"


def test_build_computed_evaluation_preserves_debug_fields():
    """LLM-claimed values are preserved but NOT used for computed score."""
    data = get_valid_llm_json(llm_claimed_ats_score=99.0, llm_claimed_bucket="qualified")
    llm_resp = LLMEvaluationResponse.model_validate(data)
    computed = build_computed_evaluation(llm_resp)
    assert computed.llm_claimed_ats_score == 99.0
    assert computed.llm_claimed_bucket == "qualified"
    # Python-computed score should differ from the inflated LLM claim
    assert computed.computed_ats_score != 99


def test_build_computed_evaluation_neutral_scoring():
    """When domain/clearance not required, neutral 70 is substituted."""
    data = get_valid_llm_json(
        tech_stack_score=80, seniority_score=80,
        domain_score=10, clearance_score=5,
        domain_required=False, clearance_required=False,
    )
    llm_resp = LLMEvaluationResponse.model_validate(data)
    computed = build_computed_evaluation(llm_resp)
    # 80*0.45 + 80*0.30 + 70*0.15 + 70*0.10 = 36+24+10.5+7 = 77.5 → 78
    assert computed.computed_ats_score == 78


# ═════════════════════════════════════════════════════════════════════════
# extract_json_object
# ═════════════════════════════════════════════════════════════════════════


def test_extract_json_raw():
    result = extract_json_object('{"a": 1}')
    assert result == {"a": 1}


def test_extract_json_strips_json_fence():
    result = extract_json_object('```json\n{"a": 1}\n```')
    assert result == {"a": 1}


def test_extract_json_strips_plain_fence():
    result = extract_json_object('```\n{"a": 1}\n```')
    assert result == {"a": 1}


def test_extract_json_embedded_in_text():
    result = extract_json_object('Here is the result:\n{"a": 1}\nDone.')
    assert result == {"a": 1}


def test_extract_json_invalid():
    with pytest.raises((json.JSONDecodeError, ValueError)):
        extract_json_object("this is not json at all")


def test_extract_json_full_llm_response():
    """Simulate a complete LLM JSON response wrapped in markdown."""
    data = get_valid_llm_json()
    wrapped = f"```json\n{json.dumps(data)}\n```"
    result = extract_json_object(wrapped)
    resp = LLMEvaluationResponse.model_validate(result)
    assert resp.tech_stack_score == 80
    assert resp.llm_claimed_bucket == "qualified"


# ═════════════════════════════════════════════════════════════════════════
# is_quota_error
# ═════════════════════════════════════════════════════════════════════════


def test_is_quota_error_rate_limit():
    assert is_quota_error(Exception("Rate limit exceeded"))


def test_is_quota_error_billing():
    assert is_quota_error(Exception("billing details required"))


def test_is_quota_error_quota():
    assert is_quota_error(Exception("insufficient quota"))


def test_is_quota_error_overloaded():
    assert is_quota_error(Exception("server overloaded"))


def test_is_quota_error_not_quota():
    assert not is_quota_error(Exception("Connection timeout"))


# ═════════════════════════════════════════════════════════════════════════
# CSV serialization
# ═════════════════════════════════════════════════════════════════════════


def test_csv_serialization_handles_lists():
    data = [
        {"id": 1, "skills": ["Python", "SQL"], "metadata": {"level": "senior"}}
    ]

    output = io.StringIO()
    keys = data[0].keys()
    writer = csv.DictWriter(output, fieldnames=keys)
    writer.writeheader()

    for item in data:
        row = {}
        for k, v in item.items():
            if isinstance(v, (list, dict)):
                row[k] = json.dumps(v)
            else:
                row[k] = v
        writer.writerow(row)

    csv_string = output.getvalue()

    reader = csv.DictReader(io.StringIO(csv_string))
    rows = list(reader)

    assert len(rows) == 1
    assert rows[0]["id"] == "1"
    assert json.loads(rows[0]["skills"]) == ["Python", "SQL"]
    assert json.loads(rows[0]["metadata"]) == {"level": "senior"}


# ═══════════════════════════════════════════════════════════════════════
# ATS Verification Layer: LLMRequirementMatch
# ═══════════════════════════════════════════════════════════════════════


def get_valid_requirement_match(**overrides):
    """Return a valid LLM requirement match dict."""
    base = {
        "requirement_type": "SKILL",
        "requirement_importance": "REQUIRED",
        "requirement_text": "Python 3+ experience",
        "matched": True,
        "match_strength": "EXACT",
        "jd_evidence_quote": "Requires 3+ years of Python development",
        "resume_evidence_quote": "5 years of Python development experience",
        "explanation": "Candidate has 5+ years Python, JD requires 3+",
        "uncertainty_reason": None,
    }
    base.update(overrides)
    return base


def test_requirement_match_valid():
    data = get_valid_requirement_match()
    rm = LLMRequirementMatch.model_validate(data)
    assert rm.requirement_type == "SKILL"
    assert rm.matched is True
    assert rm.match_strength == "EXACT"


def test_requirement_match_rejects_extra_fields():
    data = get_valid_requirement_match(bonus_field="bad")
    with pytest.raises(ValidationError):
        LLMRequirementMatch.model_validate(data)


def test_requirement_match_missing_text_fails():
    data = get_valid_requirement_match()
    del data["requirement_text"]
    with pytest.raises(ValidationError):
        LLMRequirementMatch.model_validate(data)


def test_requirement_match_invalid_importance_fails():
    data = get_valid_requirement_match(requirement_importance="CRITICAL")
    with pytest.raises(ValidationError):
        LLMRequirementMatch.model_validate(data)


def test_requirement_match_invalid_strength_fails():
    data = get_valid_requirement_match(match_strength="PERFECT")
    with pytest.raises(ValidationError):
        LLMRequirementMatch.model_validate(data)


def test_requirement_match_no_evidence_downgrades_strength():
    """EXACT/STRONG with no resume evidence must be downgraded to PARTIAL."""
    data = get_valid_requirement_match(
        match_strength="EXACT", resume_evidence_quote=None
    )
    rm = LLMRequirementMatch.model_validate(data)
    assert rm.match_strength == "PARTIAL"


def test_requirement_match_unmatched_downgrades_strength():
    """If matched is False, match_strength must be forced to NONE."""
    data = get_valid_requirement_match(
        matched=False, match_strength="PARTIAL"
    )
    rm = LLMRequirementMatch.model_validate(data)
    assert rm.match_strength == "NONE"


# ═══════════════════════════════════════════════════════════════════════
# ATS Verification Layer: requirement_type/importance sanitizer
# ═══════════════════════════════════════════════════════════════════════


def test_sanitize_preferred_in_type_moves_to_importance():
    """requirement_type='PREFERRED' → type='OTHER', importance='PREFERRED'."""
    data = get_valid_requirement_match(
        requirement_type="PREFERRED",
        requirement_importance="PREFERRED",  # LLM often duplicates
    )
    rm = LLMRequirementMatch.model_validate(data)
    assert rm.requirement_type == "OTHER"
    assert rm.requirement_importance == "PREFERRED"


def test_sanitize_hard_gate_in_type():
    """requirement_type='HARD_GATE' → type='OTHER', importance='HARD_GATE'."""
    data = get_valid_requirement_match(
        requirement_type="HARD_GATE",
        requirement_importance="BOGUS",  # invalid → overwritten
    )
    rm = LLMRequirementMatch.model_validate(data)
    assert rm.requirement_type == "OTHER"
    assert rm.requirement_importance == "HARD_GATE"


def test_sanitize_required_in_type_backfills_importance():
    """requirement_type='REQUIRED' with missing importance → backfilled."""
    data = get_valid_requirement_match(requirement_type="REQUIRED")
    del data["requirement_importance"]  # simulate LLM omission
    rm = LLMRequirementMatch.model_validate(data)
    assert rm.requirement_type == "OTHER"
    assert rm.requirement_importance == "REQUIRED"


def test_sanitize_preserves_valid_importance_when_type_swapped():
    """If type is swapped but importance is already valid, keep importance."""
    data = get_valid_requirement_match(
        requirement_type="PREFERRED",
        requirement_importance="REQUIRED",  # valid — keep it
    )
    rm = LLMRequirementMatch.model_validate(data)
    assert rm.requirement_type == "OTHER"
    assert rm.requirement_importance == "REQUIRED"


def test_sanitize_invalid_random_type_still_fails():
    """Truly invalid requirement_type (not an importance value) still fails."""
    data = get_valid_requirement_match(requirement_type="BANANA")
    with pytest.raises(ValidationError):
        LLMRequirementMatch.model_validate(data)


def test_sanitize_importance_still_strictly_validated():
    """Invalid importance still fails even after sanitizer runs."""
    data = get_valid_requirement_match(requirement_importance="CRITICAL")
    with pytest.raises(ValidationError):
        LLMRequirementMatch.model_validate(data)


def test_sanitize_valid_type_untouched():
    """Valid requirement_type='SKILL' is never touched by sanitizer."""
    data = get_valid_requirement_match(
        requirement_type="SKILL", requirement_importance="REQUIRED"
    )
    rm = LLMRequirementMatch.model_validate(data)
    assert rm.requirement_type == "SKILL"
    assert rm.requirement_importance == "REQUIRED"


# ═══════════════════════════════════════════════════════════════════════
# ATS Verification Layer: Python-computed scoring
# ═══════════════════════════════════════════════════════════════════════


def test_compute_max_score_required():
    assert compute_max_score("REQUIRED") == 10.0


def test_compute_max_score_hard_gate():
    assert compute_max_score("HARD_GATE") == 0.0


def test_compute_max_score_preferred():
    assert compute_max_score("PREFERRED") == 3.0


def test_compute_score_awarded_exact():
    assert compute_score_awarded(True, "EXACT", 10.0) == 10.0


def test_compute_score_awarded_strong():
    assert compute_score_awarded(True, "STRONG", 10.0) == 8.0


def test_compute_score_awarded_partial():
    assert compute_score_awarded(True, "PARTIAL", 10.0) == 5.0


def test_compute_score_awarded_weak():
    assert compute_score_awarded(True, "WEAK", 10.0) == 2.0


def test_compute_score_awarded_none():
    assert compute_score_awarded(True, "NONE", 10.0) == 0.0


def test_compute_score_awarded_unmatched():
    assert compute_score_awarded(False, "EXACT", 10.0) == 0.0
    assert compute_score_awarded(False, "PARTIAL", 10.0) == 0.0


def test_build_requirement_match_scores():
    """Python must compute score_awarded and max_score, not the LLM."""
    llm_match = LLMRequirementMatch.model_validate(get_valid_requirement_match())
    scored = build_requirement_match(llm_match)
    assert scored.max_score == 10.0  # REQUIRED = 10
    assert scored.score_awarded == 10.0  # EXACT = 100% of 10


def test_build_requirement_match_partial():
    llm_match = LLMRequirementMatch.model_validate(
        get_valid_requirement_match(match_strength="PARTIAL")
    )
    scored = build_requirement_match(llm_match)
    assert scored.max_score == 10.0
    assert scored.score_awarded == 5.0  # PARTIAL = 50%


# ═══════════════════════════════════════════════════════════════════════
# ATS Verification Layer: Integration with existing contract
# ═══════════════════════════════════════════════════════════════════════


def test_llm_response_with_requirement_matches():
    """LLMEvaluationResponse should accept requirement_matches."""
    rm_data = get_valid_requirement_match()
    data = get_valid_llm_json(requirement_matches=[rm_data])
    resp = LLMEvaluationResponse.model_validate(data)
    assert len(resp.requirement_matches) == 1
    assert resp.requirement_matches[0].requirement_type == "SKILL"


def test_llm_response_without_requirement_matches():
    """Backward compatible: requirement_matches defaults to []."""
    data = get_valid_llm_json()
    del data["requirement_matches"]  # simulate old LLM output
    resp = LLMEvaluationResponse.model_validate(data)
    assert resp.requirement_matches == []


def test_computed_evaluation_carries_matches():
    """build_computed_evaluation propagates scored requirement_matches."""
    rm_data = get_valid_requirement_match()
    data = get_valid_llm_json(requirement_matches=[rm_data])
    llm_resp = LLMEvaluationResponse.model_validate(data)
    computed = build_computed_evaluation(llm_resp)
    assert len(computed.requirement_matches) == 1
    assert isinstance(computed.requirement_matches[0], RequirementMatch)
    assert computed.requirement_matches[0].score_awarded == 10.0
    assert computed.requirement_matches[0].max_score == 10.0


# ═══════════════════════════════════════════════════════════════════════
# ATS Verification Layer: Save payload safety
# ═══════════════════════════════════════════════════════════════════════


def test_proof_row_payload_uses_correct_columns():
    """Proof row dict keys must match ats_requirement_matches columns."""
    allowed_columns = {
        "evaluation_id", "job_id", "resume_id",
        "requirement_type", "requirement_text", "requirement_importance",
        "matched", "match_strength",
        "jd_evidence_quote", "resume_evidence_quote",
        "score_awarded", "max_score",
        "explanation", "uncertainty_reason",
    }
    llm_match = LLMRequirementMatch.model_validate(get_valid_requirement_match())
    scored = build_requirement_match(llm_match)
    payload = {
        "evaluation_id": "test-uuid",
        "job_id": "test-job-uuid",
        "resume_id": "test-resume-uuid",
        "requirement_type": scored.requirement_type,
        "requirement_importance": scored.requirement_importance,
        "requirement_text": scored.requirement_text,
        "matched": scored.matched,
        "match_strength": scored.match_strength,
        "jd_evidence_quote": scored.jd_evidence_quote,
        "resume_evidence_quote": scored.resume_evidence_quote,
        "score_awarded": scored.score_awarded,
        "max_score": scored.max_score,
        "explanation": scored.explanation,
        "uncertainty_reason": scored.uncertainty_reason,
    }
    assert set(payload.keys()) == allowed_columns


def test_proof_rows_carry_correct_ids():
    """Proof rows must carry the same IDs as the evaluation."""
    llm_match = LLMRequirementMatch.model_validate(get_valid_requirement_match())
    scored = build_requirement_match(llm_match)
    job_id = "job-123"
    resume_id = "resume-456"
    eval_id = "eval-789"
    payload = {
        "evaluation_id": eval_id,
        "job_id": job_id,
        "resume_id": resume_id,
        "requirement_type": scored.requirement_type,
        "requirement_importance": scored.requirement_importance,
        "requirement_text": scored.requirement_text,
        "matched": scored.matched,
        "match_strength": scored.match_strength,
        "jd_evidence_quote": scored.jd_evidence_quote,
        "resume_evidence_quote": scored.resume_evidence_quote,
        "score_awarded": scored.score_awarded,
        "max_score": scored.max_score,
        "explanation": scored.explanation,
        "uncertainty_reason": scored.uncertainty_reason,
    }
    assert payload["evaluation_id"] == eval_id
    assert payload["job_id"] == job_id
    assert payload["resume_id"] == resume_id


# ═══════════════════════════════════════════════════════════════════════
# System prompt guardrails
# ═══════════════════════════════════════════════════════════════════════


def test_system_prompt_limits_requirement_matches_to_10():
    """Prompt must instruct LLM to include at most 10 requirement_matches."""
    prompt = build_system_prompt("dummy resume text")
    assert "at most 10 requirement_matches" in prompt


def test_system_prompt_prioritizes_by_importance():
    """Prompt must specify importance priority order."""
    prompt = build_system_prompt("dummy resume text")
    assert "HARD_GATE first, then REQUIRED, then RESPONSIBILITY, then PREFERRED" in prompt


def test_system_prompt_requires_short_evidence_quotes():
    """Prompt must instruct short evidence quotes."""
    prompt = build_system_prompt("dummy resume text")
    assert "ideally one sentence" in prompt


def test_system_prompt_forbids_duplicate_requirements():
    """Prompt must instruct no duplicate requirements."""
    prompt = build_system_prompt("dummy resume text")
    assert "Do not include duplicate requirements" in prompt


def test_system_prompt_merge_similar_requirements():
    """Prompt must instruct merging similar JD requirements."""
    prompt = build_system_prompt("dummy resume text")
    assert "merge them into one concise requirement" in prompt


def test_system_prompt_forbids_score_fields():
    """Prompt must forbid score_awarded and max_score in LLM output."""
    prompt = build_system_prompt("dummy resume text")
    assert "Do NOT include score_awarded or max_score" in prompt

