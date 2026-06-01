import pytest
from unittest.mock import patch, MagicMock
from src.orchestration.openclaw_orchestrator import run_full_cycle, _build_stage_result

@patch("src.orchestration.openclaw_orchestrator.os.getenv")
@patch("src.orchestration.openclaw_orchestrator.get_supabase_client")
@patch("src.orchestration.openclaw_orchestrator.run_fetch_stage")
@patch("src.orchestration.openclaw_orchestrator.run_dedup_stage")
@patch("src.orchestration.openclaw_orchestrator.run_insert_stage")
@patch("src.orchestration.openclaw_orchestrator.run_prefilter_stage")
@patch("src.orchestration.openclaw_orchestrator.run_evaluation_stage")
@patch("src.orchestration.openclaw_orchestrator.run_verification_stage")
@patch("src.orchestration.openclaw_orchestrator.run_notification_stage")
def test_orchestrator_calls_stages_in_order(
    mock_notif, mock_verify, mock_eval, mock_prefilter, mock_insert, mock_dedup, mock_fetch, mock_get_supabase, mock_getenv
):
    """Test that the orchestrator calls all stages sequentially when successful."""
    mock_getenv.return_value = "http://dummy"
    
    mock_fetch.return_value = (_build_stage_result("Fetch", "success"), [{"id": 1}])
    mock_dedup.return_value = (_build_stage_result("Dedup", "success"), [{"id": 1}], [])
    mock_insert.return_value = _build_stage_result("Insert", "success")
    mock_prefilter.return_value = _build_stage_result("Prefilter", "success")
    mock_eval.return_value = (_build_stage_result("Evaluation", "success"), {})
    mock_verify.return_value = _build_stage_result("Verification", "success")
    mock_notif.return_value = _build_stage_result("Notification", "success")

    results = run_full_cycle({})

    assert "fetch" in results
    assert "dedup" in results
    assert "insert" in results
    assert "prefilter" in results
    assert "evaluation" in results
    assert "verification" in results
    assert "notification" in results

    mock_fetch.assert_called_once()
    mock_dedup.assert_called_once()
    mock_insert.assert_called_once()
    mock_prefilter.assert_called_once()
    mock_eval.assert_called_once()
    mock_verify.assert_called_once()
    mock_notif.assert_called_once()

@patch("src.orchestration.openclaw_orchestrator.os.getenv")
@patch("src.orchestration.openclaw_orchestrator.run_fetch_stage")
@patch("src.orchestration.openclaw_orchestrator.run_dedup_stage")
def test_orchestrator_aborts_on_failed_fetch(mock_dedup, mock_fetch, mock_getenv):
    """Test that a failed fetch aborts the cycle and does not proceed silently."""
    mock_getenv.return_value = "dummy"
    
    mock_fetch.return_value = (_build_stage_result("Fetch", "failed", errors=["API down"]), [])
    
    results = run_full_cycle({})
    
    assert results["fetch"]["status"] == "failed"
    assert "dedup" not in results  # Should not proceed
    mock_dedup.assert_not_called()
