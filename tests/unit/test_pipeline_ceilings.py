"""
Unit tests for pipeline_orchestrator._apply_evaluation_ceilings.
No DB, no LLM, no network.
"""
from src.orchestration.pipeline_orchestrator import _apply_evaluation_ceilings


class TestApplyEvaluationCeilings:
    def test_no_ceilings_configured(self):
        assert _apply_evaluation_ceilings(100, 10, None, None) == (100, 10)

    def test_clamp_jobs_over_ceiling(self):
        jobs, concurrent = _apply_evaluation_ceilings(100, 5, 50, None)
        assert jobs == 50
        assert concurrent == 5

    def test_no_clamp_jobs_under_ceiling(self):
        assert _apply_evaluation_ceilings(30, 5, 50, None) == (30, 5)

    def test_jobs_at_exact_ceiling_allowed(self):
        assert _apply_evaluation_ceilings(50, 5, 50, None) == (50, 5)

    def test_clamp_concurrent_over_ceiling(self):
        jobs, concurrent = _apply_evaluation_ceilings(50, 10, None, 5)
        assert jobs == 50
        assert concurrent == 5

    def test_no_clamp_concurrent_under_ceiling(self):
        assert _apply_evaluation_ceilings(50, 3, None, 5) == (50, 3)

    def test_concurrent_at_exact_ceiling_allowed(self):
        assert _apply_evaluation_ceilings(50, 5, None, 5) == (50, 5)

    def test_both_clamped_independently(self):
        jobs, concurrent = _apply_evaluation_ceilings(200, 20, 50, 5)
        assert jobs == 50
        assert concurrent == 5

    def test_string_ceiling_coerced(self):
        jobs, concurrent = _apply_evaluation_ceilings(100, 10, "50", "5")
        assert jobs == 50
        assert concurrent == 5

    def test_only_jobs_exceeds(self):
        jobs, concurrent = _apply_evaluation_ceilings(100, 3, 50, 5)
        assert jobs == 50
        assert concurrent == 3

    def test_only_concurrent_exceeds(self):
        jobs, concurrent = _apply_evaluation_ceilings(30, 10, 50, 5)
        assert jobs == 30
        assert concurrent == 5
