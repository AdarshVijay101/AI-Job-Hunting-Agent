import pytest
from src.contracts.job_evaluation_contract import decide_final_bucket, RequirementMatch

def create_match(matched: bool, importance: str, req_type: str = "SKILL", strength: str = "EXACT") -> RequirementMatch:
    return RequirementMatch(
        requirement_type=req_type,
        requirement_importance=importance,
        requirement_text="Test",
        matched=matched,
        match_strength=strength,
        score_awarded=10.0 if matched else 0.0,
        max_score=10.0,
        explanation="test"
    )

def test_strict_mode_preserves_old_behavior():
    # >=70 and tech>=70 and seniority>=70 -> QUALIFIED
    assert decide_final_bucket(75, 75, 75, 70, False, False, False, False, mode="strict") == "QUALIFIED"
    
    # Missing seniority -> DISQUALIFIED because score=75 fails the AMBIGUOUS condition (55 <= score < 70)
    assert decide_final_bucket(75, 75, 60, 70, False, False, False, False, mode="strict") == "DISQUALIFIED"
    
    # 55-69 -> AMBIGUOUS
    assert decide_final_bucket(60, 60, 60, 70, False, False, False, False, mode="strict") == "AMBIGUOUS"
    
    # <55 -> DISQUALIFIED
    assert decide_final_bucket(50, 50, 50, 70, False, False, False, False, mode="strict") == "DISQUALIFIED"

def test_practical_mode_converts_40_54_with_3_transferable_to_ambiguous():
    # Score 45 (normally DISQUALIFIED in strict), but has 3 transferable matches
    matches = [
        create_match(True, "REQUIRED", strength="PARTIAL"),
        create_match(True, "REQUIRED", strength="STRONG"),
        create_match(True, "RESPONSIBILITY", strength="EXACT")
    ]
    assert decide_final_bucket(45, 45, 45, 70, False, False, False, False, requirement_matches=matches, mode="practical") == "AMBIGUOUS"

def test_practical_mode_keeps_40_54_with_fewer_than_3_transferable_disqualified():
    # Score 45, only 2 transferable matches
    matches = [
        create_match(True, "REQUIRED", strength="PARTIAL"),
        create_match(True, "REQUIRED", strength="STRONG")
    ]
    assert decide_final_bucket(45, 45, 45, 70, False, False, False, False, requirement_matches=matches, mode="practical") == "DISQUALIFIED"

def test_practical_mode_does_not_let_preferred_only_rescue():
    # Score 45, 4 matches but they are all PREFERRED
    matches = [create_match(True, "PREFERRED", strength="EXACT") for _ in range(4)]
    assert decide_final_bucket(45, 45, 45, 70, False, False, False, False, requirement_matches=matches, mode="practical") == "DISQUALIFIED"

def test_aggressive_mode_makes_score_25_ambiguous():
    assert decide_final_bucket(25, 25, 25, 70, False, False, False, False, mode="aggressive") == "AMBIGUOUS"
    assert decide_final_bucket(24, 25, 25, 70, False, False, False, False, mode="aggressive") == "DISQUALIFIED"

def test_legal_security_conflicts_disqualify_in_all_modes():
    modes = ["strict", "practical", "aggressive"]
    for m in modes:
        # Sponsorship conflict
        assert decide_final_bucket(90, 90, 90, 90, False, True, False, False, mode=m) == "DISQUALIFIED"
        # ITAR conflict
        assert decide_final_bucket(90, 90, 90, 90, False, False, True, False, mode=m) == "DISQUALIFIED"
        # Explicit clearance missing
        assert decide_final_bucket(90, 90, 90, 60, False, False, False, True, mode=m) == "DISQUALIFIED"
        
        # True hard gate failed passed directly
        assert decide_final_bucket(90, 90, 90, 90, True, False, False, False, mode=m) == "DISQUALIFIED"

from src.contracts.job_evaluation_contract import LLMEvaluationResponse, build_computed_evaluation, LLMRequirementMatch

def test_years_gap_alone_does_not_force_hard_disqualification_in_practical_mode():
    # In practical mode, hard_disqualifier = True shouldn't blindly disqualify 
    # unless it's backed by a true hard gate in requirement matches.
    
    match = LLMRequirementMatch(
        requirement_type="EXPERIENCE",
        requirement_importance="HARD_GATE",
        requirement_text="10 years",
        matched=False,
        match_strength="NONE",
        explanation="test"
    )
    
    llm_resp = LLMEvaluationResponse(
        tech_stack_score=80,
        seniority_score=60,
        domain_score=80,
        clearance_score=80,
        overall_fit_score=80,
        domain_required=False,
        clearance_required=False,
        hard_disqualifier=True, # LLM thinks this years gap is a hard disqualifier
        matched_required_skills=[],
        missing_required_skills=[],
        matched_preferred_skills=[],
        missing_preferred_skills=[],
        reasoning="test",
        recommended_next_action="Apply",
        llm_claimed_ats_score=80.0,
        llm_claimed_bucket="qualified",
        requirement_matches=[match]
    )
    
    # In practical mode, an EXPERIENCE gap is not a true hard gate.
    # Tech is 80, score is 80 -> QUALIFIED
    computed = build_computed_evaluation(llm_resp, mode="practical")
    assert computed.final_bucket == "QUALIFIED"
    assert computed.hard_disqualifier is False # The computed logic corrects the LLM boolean
    
    # In strict mode, it WILL disqualify because it trusts hard_disqualifier=True blindly
    computed_strict = build_computed_evaluation(llm_resp, mode="strict")
    assert computed_strict.final_bucket == "DISQUALIFIED"
    assert computed_strict.hard_disqualifier is True
