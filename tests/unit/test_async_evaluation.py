import asyncio
import json
import pytest
import pytest_asyncio
from unittest.mock import AsyncMock, MagicMock, patch

pytestmark = pytest.mark.asyncio


# ── Cycle 1: call_llm_raw_async returns a string ─────────────────────────────

@pytest.mark.asyncio
async def test_call_llm_raw_async_returns_string():
    from src.llm.llm_client import call_llm_raw_async

    mock_response = '{"status": "ok"}'

    with patch("src.llm.llm_client._call_openai_async", new=AsyncMock(return_value=mock_response)):
        result = await call_llm_raw_async(
            system_prompt="sys",
            user_prompt="user",
            provider="openai_compatible",
            model="test-model",
            max_tokens=100,
            temperature=0.0,
        )

    assert isinstance(result, str)
    assert result == mock_response


# ── Cycle 2: _evaluate_single_job_async updates stats on success ─────────────

_VALID_LLM_RESPONSE = json.dumps({
    "tech_stack_score": 80,
    "seniority_score": 75,
    "domain_score": 70,
    "clearance_score": 70,
    "overall_fit_score": 78,
    "domain_required": False,
    "clearance_required": False,
    "explicit_clearance_required": False,
    "hard_disqualifier": False,
    "sponsorship_conflict": False,
    "itar_conflict": False,
    "matched_required_skills": ["Python"],
    "missing_required_skills": [],
    "matched_preferred_skills": [],
    "missing_preferred_skills": [],
    "evidence_quotes": [],
    "reasoning": "Strong match overall.",
    "risk_notes": [],
    "recommended_next_action": "Apply",
    "hard_disqualifier_reason": None,
    "llm_claimed_ats_score": None,
    "llm_claimed_bucket": None,
    "requirement_matches": [],
})

_SAMPLE_JOB = {
    "id": "job-1",
    "job_title": "Software Engineer",
    "company_name": "Acme",
    "jd": "Build stuff with Python.",
    "prefilter_decision": "pass",
    "disqualifier_flags": [],
}


@pytest.mark.asyncio
async def test_evaluate_single_job_async_success():
    from src.orchestration.openclaw_orchestrator import _evaluate_single_job_async

    stats = {"qualified": 0, "ambiguous": 0, "disqualified": 0, "error": 0,
             "evaluated": 0, "parse_failed": 0, "schema_failed": 0, "proof_rows_inserted": 0}

    with patch("src.orchestration.openclaw_orchestrator.call_llm_raw_async", new=AsyncMock(return_value=_VALID_LLM_RESPONSE)):
        with patch("src.orchestration.openclaw_orchestrator.save_valid_evaluation", return_value="eval-id-1"):
            await _evaluate_single_job_async(
                job=_SAMPLE_JOB,
                supabase=MagicMock(),
                run_id="run-1",
                provider="openai_compatible",
                model_name="test-model",
                resume_id="resume-1",
                system_prompt="sys",
                max_tokens=100,
                temperature=0.0,
                stats=stats,
                stats_lock=asyncio.Lock(),
                semaphore=asyncio.Semaphore(10),
            )

    assert stats["evaluated"] == 1
    assert stats["error"] == 0
    assert stats["qualified"] == 1


# ── Cycle 3: 3 jobs with concurrency=2 all complete ──────────────────────────

@pytest.mark.asyncio
async def test_three_jobs_with_concurrency_2():
    from src.orchestration.openclaw_orchestrator import _evaluate_single_job_async

    jobs = [
        {**_SAMPLE_JOB, "id": f"job-{i}", "company_name": f"Co{i}"}
        for i in range(3)
    ]
    stats = {"qualified": 0, "ambiguous": 0, "disqualified": 0, "error": 0,
             "evaluated": 0, "parse_failed": 0, "schema_failed": 0, "proof_rows_inserted": 0}
    stats_lock = asyncio.Lock()
    semaphore = asyncio.Semaphore(2)

    with patch("src.orchestration.openclaw_orchestrator.call_llm_raw_async", new=AsyncMock(return_value=_VALID_LLM_RESPONSE)):
        with patch("src.orchestration.openclaw_orchestrator.save_valid_evaluation", return_value="eval-id"):
            await asyncio.gather(*[
                _evaluate_single_job_async(
                    job=job,
                    supabase=MagicMock(),
                    run_id="run-1",
                    provider="openai_compatible",
                    model_name="test-model",
                    resume_id="resume-1",
                    system_prompt="sys",
                    max_tokens=100,
                    temperature=0.0,
                    stats=stats,
                    stats_lock=stats_lock,
                    semaphore=semaphore,
                )
                for job in jobs
            ])

    assert stats["evaluated"] == 3
    assert stats["error"] == 0
    assert stats["qualified"] == 3


# ── Cycle 4: one job failure doesn't cancel the rest ─────────────────────────

@pytest.mark.asyncio
async def test_one_failure_does_not_cancel_others():
    from src.orchestration.openclaw_orchestrator import _evaluate_single_job_async

    jobs = [
        {**_SAMPLE_JOB, "id": f"job-{i}", "company_name": f"Co{i}"}
        for i in range(3)
    ]
    stats = {"qualified": 0, "ambiguous": 0, "disqualified": 0, "error": 0,
             "evaluated": 0, "parse_failed": 0, "schema_failed": 0, "proof_rows_inserted": 0}
    stats_lock = asyncio.Lock()
    semaphore = asyncio.Semaphore(3)

    call_count = 0

    async def llm_side_effect(**kwargs):
        nonlocal call_count
        call_count += 1
        if call_count == 2:
            raise RuntimeError("provider error")
        return _VALID_LLM_RESPONSE

    mock_supabase = MagicMock()
    mock_supabase.table.return_value.update.return_value.eq.return_value.execute.return_value = MagicMock()

    with patch("src.orchestration.openclaw_orchestrator.call_llm_raw_async", side_effect=llm_side_effect):
        with patch("src.orchestration.openclaw_orchestrator.save_valid_evaluation", return_value="eval-id"):
            with patch("src.orchestration.openclaw_orchestrator.save_failed_evaluation"):
                await asyncio.gather(*[
                    _evaluate_single_job_async(
                        job=job,
                        supabase=mock_supabase,
                        run_id="run-1",
                        provider="openai_compatible",
                        model_name="test-model",
                        resume_id="resume-1",
                        system_prompt="sys",
                        max_tokens=100,
                        temperature=0.0,
                        stats=stats,
                        stats_lock=stats_lock,
                        semaphore=semaphore,
                    )
                    for job in jobs
                ])

    assert stats["evaluated"] == 2
    assert stats["error"] == 1


# ── Cycle 5: quota error sets quota_exhausted flag ───────────────────────────

@pytest.mark.asyncio
async def test_quota_error_sets_exhausted_flag():
    from src.orchestration.openclaw_orchestrator import _evaluate_single_job_async

    job = {**_SAMPLE_JOB, "id": "job-quota"}
    stats = {"qualified": 0, "ambiguous": 0, "disqualified": 0, "error": 0,
             "evaluated": 0, "parse_failed": 0, "schema_failed": 0, "proof_rows_inserted": 0}
    quota_exhausted_flag = [False]

    class FakeRateLimitError(Exception):
        pass

    with patch("src.orchestration.openclaw_orchestrator.call_llm_raw_async", new=AsyncMock(side_effect=FakeRateLimitError("rate limit exceeded"))):
        with patch("src.orchestration.openclaw_orchestrator.is_quota_error", return_value=True):
            with patch("src.orchestration.openclaw_orchestrator.save_failed_evaluation"):
                await _evaluate_single_job_async(
                    job=job,
                    supabase=MagicMock(),
                    run_id="run-1",
                    provider="openai_compatible",
                    model_name="test-model",
                    resume_id="resume-1",
                    system_prompt="sys",
                    max_tokens=100,
                    temperature=0.0,
                    stats=stats,
                    stats_lock=asyncio.Lock(),
                    semaphore=asyncio.Semaphore(10),
                    stop_on_quota_error=True,
                    quota_exhausted_flag=quota_exhausted_flag,
                )

    assert quota_exhausted_flag[0] is True
    assert stats["error"] == 1
    assert stats["evaluated"] == 0


# ── Cycle 6: flatten_llm_json handles nested LLM output ──────────────────────

def test_flatten_llm_json_flat_passthrough():
    """A response already at the top level passes through unchanged."""
    from src.orchestration.openclaw_orchestrator import flatten_llm_json
    flat = {"tech_stack_score": 80, "hard_disqualifier": False, "reasoning": "Good fit."}
    assert flatten_llm_json(flat) == flat


def test_flatten_llm_json_requirement_flags():
    """Fields nested under requirement_flags are lifted to top level."""
    from src.orchestration.openclaw_orchestrator import flatten_llm_json
    nested = {
        "tech_stack_score": 80,
        "requirement_flags": {
            "domain_required": False,
            "clearance_required": False,
            "hard_disqualifier": True,
            "sponsorship_conflict": False,
            "itar_conflict": False,
        },
    }
    result = flatten_llm_json(nested)
    assert "requirement_flags" not in result
    assert result["hard_disqualifier"] is True
    assert result["domain_required"] is False
    assert result["tech_stack_score"] == 80


def test_flatten_llm_json_skill_analysis():
    """Fields nested under skill_analysis are lifted to top level."""
    from src.orchestration.openclaw_orchestrator import flatten_llm_json
    nested = {
        "tech_stack_score": 80,
        "skill_analysis": {
            "matched_required_skills": ["Python"],
            "missing_required_skills": ["Go"],
            "matched_preferred_skills": [],
            "missing_preferred_skills": [],
        },
    }
    result = flatten_llm_json(nested)
    assert "skill_analysis" not in result
    assert result["matched_required_skills"] == ["Python"]
    assert result["missing_required_skills"] == ["Go"]


def test_flatten_llm_json_self_assessment_bucket_rename():
    """self_assessment.bucket is renamed to llm_claimed_bucket."""
    from src.orchestration.openclaw_orchestrator import flatten_llm_json
    nested = {
        "tech_stack_score": 80,
        "self_assessment": {
            "llm_claimed_ats_score": 75,
            "bucket": "qualified",
        },
    }
    result = flatten_llm_json(nested)
    assert "self_assessment" not in result
    assert result["llm_claimed_bucket"] == "qualified"
    assert result["llm_claimed_ats_score"] == 75


def test_flatten_llm_json_reasoning_as_object():
    """reasoning wrapped as a dict is unpacked; reasoning string is preserved."""
    from src.orchestration.openclaw_orchestrator import flatten_llm_json
    nested = {
        "tech_stack_score": 80,
        "reasoning": {
            "reasoning": "Strong match.",
            "risk_notes": [],
            "recommended_next_action": "Apply",
            "hard_disqualifier_reason": None,
        },
    }
    result = flatten_llm_json(nested)
    assert result["reasoning"] == "Strong match."
    assert result["recommended_next_action"] == "Apply"
    assert result["risk_notes"] == []


def test_flatten_llm_json_drops_profile_metadata():
    """profile_metadata echoed back by LLM is removed."""
    from src.orchestration.openclaw_orchestrator import flatten_llm_json
    nested = {
        "tech_stack_score": 80,
        "hard_disqualifier": False,
        "profile_metadata": {"relocation_preference": "ANYWHERE_US"},
    }
    result = flatten_llm_json(nested)
    assert "profile_metadata" not in result
    assert result["tech_stack_score"] == 80


def test_flatten_llm_json_top_level_wins_over_nested():
    """A top-level field takes precedence over the same key inside a nested section."""
    from src.orchestration.openclaw_orchestrator import flatten_llm_json
    d = {
        "hard_disqualifier": False,
        "requirement_flags": {"hard_disqualifier": True},
    }
    result = flatten_llm_json(d)
    assert result["hard_disqualifier"] is False  # top-level preserved


# ── Cycle 7: LLMRequirementMatch coerces match_strength string in matched ─────

def test_matched_string_partial_coerced_to_true():
    from src.contracts.job_evaluation_contract import LLMRequirementMatch
    rm = LLMRequirementMatch.model_validate({
        "requirement_type": "SKILL",
        "requirement_importance": "REQUIRED",
        "requirement_text": "Python",
        "matched": "PARTIAL",
        "match_strength": "PARTIAL",
        "explanation": "Candidate has Python experience.",
        "resume_evidence_quote": "Built services in Python.",
    })
    assert rm.matched is True


def test_matched_string_none_coerced_to_false():
    from src.contracts.job_evaluation_contract import LLMRequirementMatch
    rm = LLMRequirementMatch.model_validate({
        "requirement_type": "SKILL",
        "requirement_importance": "REQUIRED",
        "requirement_text": "Go",
        "matched": "NONE",
        "match_strength": "NONE",
        "explanation": "No Go experience found.",
    })
    assert rm.matched is False


def test_matched_string_backfills_match_strength():
    """If matched='PARTIAL' and match_strength is missing, match_strength is set to PARTIAL."""
    from src.contracts.job_evaluation_contract import LLMRequirementMatch
    rm = LLMRequirementMatch.model_validate({
        "requirement_type": "SKILL",
        "requirement_importance": "REQUIRED",
        "requirement_text": "Kubernetes",
        "matched": "WEAK",
        "explanation": "Some container experience but not K8s.",
        "resume_evidence_quote": "Used Docker in CI pipelines.",
    })
    assert rm.matched is True
    assert rm.match_strength == "WEAK"
