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
