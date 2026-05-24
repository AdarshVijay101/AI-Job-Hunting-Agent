import pytest
from src.pipeline.pre_filter import apply_prefilter


@pytest.fixture
def profile():
    return {
        "eligibility": {
            "sponsorship_needed": True,
            "itar_eligible": True,
            "clearance_current": False,
            "clearance_eligible": True,
        }
    }


@pytest.fixture
def phrases():
    return {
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


def test_sponsorship_denial_discards(profile, phrases):
    result = apply_prefilter(
        {"jd": "We are hiring! Note: no visa sponsorship is available for this role."},
        profile, phrases,
    )
    assert result["prefilter_decision"] == "discard"
    assert result["agent_status"] == "skipped"
    assert result["final_bucket"] == "DISQUALIFIED"
    codes = [r["reason_code"] for r in result["prefilter_reasons"]]
    assert "SPONSORSHIP_NOT_OFFERED" in codes


def test_active_clearance_discards(profile, phrases):
    result = apply_prefilter(
        {"jd": "Candidate must currently hold an active TS/SCI clearance."},
        profile, phrases,
    )
    assert result["prefilter_decision"] == "discard"
    assert result["agent_status"] == "skipped"
    assert result["final_bucket"] == "DISQUALIFIED"
    codes = [r["reason_code"] for r in result["prefilter_reasons"]]
    assert "ACTIVE_CLEARANCE_REQUIRED" in codes


def test_conditional_clearance_is_ambiguous(profile, phrases):
    result = apply_prefilter(
        {"jd": "Candidate must have the ability to obtain a TS/SCI clearance."},
        profile, phrases,
    )
    assert result["prefilter_decision"] == "ambiguous"
    assert result["agent_status"] == "pending"
    codes = [r["reason_code"] for r in result["disqualifier_flags"]]
    assert "ACTIVE_CLEARANCE_REQUIRED" in codes


def test_clean_job_passes(profile, phrases):
    result = apply_prefilter(
        {"jd": "We are looking for a Software Engineer with Python and AWS experience."},
        profile, phrases,
    )
    assert result["prefilter_decision"] == "pass"
    assert result["agent_status"] == "pending"


def test_sponsorship_false_positive_passes(profile, phrases):
    result = apply_prefilter(
        {"jd": "Sponsorship considered on a case by case basis."},
        profile, phrases,
    )
    assert result["prefilter_decision"] == "pass"
    assert result["agent_status"] == "pending"


def test_itar_check_skipped_when_eligible(profile, phrases):
    result = apply_prefilter(
        {"jd": "This role must comply with ITAR export control requirements."},
        profile, phrases,
    )
    assert result["prefilter_decision"] == "pass"


def test_itar_discards_when_not_eligible(phrases):
    itar_profile = {
        "eligibility": {
            "sponsorship_needed": False,
            "itar_eligible": False,
            "clearance_current": False,
            "clearance_eligible": True,
        }
    }
    result = apply_prefilter(
        {"jd": "This role must comply with ITAR export control requirements."},
        itar_profile, phrases,
    )
    assert result["prefilter_decision"] == "discard"
    assert result["agent_status"] == "skipped"
    assert result["final_bucket"] == "DISQUALIFIED"
    codes = [r["reason_code"] for r in result["prefilter_reasons"]]
    assert "ITAR_RESTRICTION" in codes
