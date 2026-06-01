import pytest
from unittest.mock import patch, MagicMock
from scripts.recompute_ats_decisions import recompute

@pytest.fixture
def mock_supabase():
    with patch('scripts.recompute_ats_decisions.get_supabase_client') as mock:
        client = MagicMock()
        mock.return_value = client
        yield client

@pytest.fixture
def mock_eval_data():
    return [
        {
            "id": "eval1",
            "job_id": "job1",
            "decision": "DISQUALIFIED",
            "hard_gate_found": True,
            "disqualification_reasons": ["HARD_DISQUALIFIER"],
            "llm_output": {
                "tech_stack_score": 80,
                "seniority_score": 60,
                "domain_score": 80,
                "clearance_score": 80,
                "overall_fit_score": 80,
                "domain_required": False,
                "clearance_required": False,
                "hard_disqualifier": True,
                "matched_required_skills": [],
                "missing_required_skills": [],
                "matched_preferred_skills": [],
                "missing_preferred_skills": [],
                "reasoning": "test",
                "recommended_next_action": "Apply",
                "llm_claimed_ats_score": 80,
                "llm_claimed_bucket": "DISQUALIFIED",
                "requirement_matches": [
                    {
                        "requirement_type": "EXPERIENCE",
                        "requirement_importance": "HARD_GATE",
                        "requirement_text": "test",
                        "matched": False,
                        "match_strength": "NONE",
                        "explanation": "test"
                    }
                ]
            }
        },
        {
            "id": "eval2",
            "job_id": "job2",
            "decision": "DISQUALIFIED",
            "hard_gate_found": True,
            "disqualification_reasons": ["HARD_DISQUALIFIER"],
            "llm_output": {
                "tech_stack_score": 80,
                "seniority_score": 60,
                "domain_score": 80,
                "clearance_score": 80,
                "overall_fit_score": 80,
                "domain_required": False,
                "clearance_required": False,
                "hard_disqualifier": True,
                "matched_required_skills": [],
                "missing_required_skills": [],
                "matched_preferred_skills": [],
                "missing_preferred_skills": [],
                "reasoning": "test",
                "recommended_next_action": "Apply",
                "llm_claimed_ats_score": 80,
                "llm_claimed_bucket": "DISQUALIFIED",
                "requirement_matches": [
                    {
                        "requirement_type": "LOCATION",
                        "requirement_importance": "HARD_GATE",
                        "requirement_text": "test",
                        "matched": False,
                        "match_strength": "NONE",
                        "explanation": "test"
                    }
                ]
            }
        }
    ]

@patch('scripts.recompute_ats_decisions.os.getenv')
def test_dry_run_does_not_update_supabase(mock_getenv, mock_supabase, mock_eval_data):
    mock_getenv.return_value = "practical"
    
    # Setup mock query
    mock_table = mock_supabase.table.return_value
    mock_select = mock_table.select.return_value
    mock_eq = mock_select.eq.return_value
    mock_eq.execute.return_value.data = mock_eval_data
    
    with patch('argparse.ArgumentParser.parse_args') as mock_args:
        mock_args.return_value.apply = False
        mock_args.return_value.gold_only = False
        mock_args.return_value.job_id = None
        
        recompute()
        
    # The update method should not be called
    mock_table.update.assert_not_called()

@patch('scripts.recompute_ats_decisions.os.getenv')
@patch('builtins.input')
def test_apply_updates_only_intended_columns(mock_input, mock_getenv, mock_supabase, mock_eval_data):
    mock_getenv.return_value = "practical"
    mock_input.return_value = "APPLY"
    
    mock_table = mock_supabase.table.return_value
    mock_select = mock_table.select.return_value
    mock_eq = mock_select.eq.return_value
    mock_eq.execute.return_value.data = mock_eval_data
    
    with patch('argparse.ArgumentParser.parse_args') as mock_args:
        mock_args.return_value.apply = True
        mock_args.return_value.gold_only = False
        mock_args.return_value.job_id = None
        
        recompute()
        
    # Check that update was called with the correct columns
    assert mock_table.update.called
    
    # eval1 should change from DISQUALIFIED to QUALIFIED because EXPERIENCE isn't a true hard gate in practical mode
    update_calls = mock_table.update.call_args_list
    
    # We should have 1 update to job_evaluations and 1 update to jobs (eval2 won't change because LOCATION is a true hard gate)
    assert len(update_calls) == 2
    
    # The first call should be to job_evaluations
    eval_update_args = update_calls[0][0][0]
    assert "decision" in eval_update_args
    assert "hard_gate_found" in eval_update_args
    assert "hard_gate_phrase" in eval_update_args
    assert "disqualification_reasons" in eval_update_args
    assert eval_update_args["decision"] == "QUALIFIED"
    assert eval_update_args["hard_gate_found"] is False
    assert "ats_score" not in eval_update_args # Important: Should not be updated based on requirements
    
    # The second call should be to jobs
    job_update_args = update_calls[1][0][0]
    assert "final_bucket" in job_update_args
    assert "latest_ats_score" not in job_update_args

@patch('scripts.recompute_ats_decisions.os.getenv')
@patch('scripts.recompute_ats_decisions.load_gold_job_ids')
def test_gold_only_filters_to_labeled_jobs(mock_load_gold, mock_getenv, mock_supabase, mock_eval_data):
    mock_getenv.return_value = "practical"
    mock_load_gold.return_value = {"job1"}
    
    mock_table = mock_supabase.table.return_value
    mock_select = mock_table.select.return_value
    mock_eq = mock_select.eq.return_value
    mock_eq.execute.return_value.data = mock_eval_data
    
    with patch('argparse.ArgumentParser.parse_args') as mock_args:
        mock_args.return_value.apply = False
        mock_args.return_value.gold_only = True
        mock_args.return_value.job_id = None
        
        # Test by checking stdout to see how many were processed
        with patch('builtins.print') as mock_print:
            recompute()
            
            # Should only find 1 eval after filtering
            mock_print.assert_any_call("Found 1 evaluations to recompute.\n")

@patch('scripts.recompute_ats_decisions.os.getenv')
def test_job_id_filters_to_one_job(mock_getenv, mock_supabase, mock_eval_data):
    mock_getenv.return_value = "practical"
    
    mock_table = mock_supabase.table.return_value
    mock_select = mock_table.select.return_value
    mock_eq_is = mock_select.eq.return_value
    
    # Set up the chain so that eq("job_id", "job2") returns an object that has an execute method returning just eval2
    mock_eq_job = MagicMock()
    mock_eq_is.eq.return_value = mock_eq_job
    mock_eq_job.execute.return_value.data = [mock_eval_data[1]]
    
    with patch('argparse.ArgumentParser.parse_args') as mock_args:
        mock_args.return_value.apply = False
        mock_args.return_value.gold_only = False
        mock_args.return_value.job_id = "job2"
        
        with patch('builtins.print') as mock_print:
            recompute()
            
            # The query should have been built with eq("job_id", "job2")
            mock_eq_is.eq.assert_called_with("job_id", "job2")
            mock_print.assert_any_call("Found 1 evaluations to recompute.\n")
