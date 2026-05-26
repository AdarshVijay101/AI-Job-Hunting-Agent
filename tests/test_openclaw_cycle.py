import pytest
import sys
import os
import json
import csv
import io

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
from scripts.run_openclaw_cycle import EvaluationResult, normalize_decision

def get_base_eval_result(ats_score=80.0, decision="QUALIFIED", hard_gate_found=False):
    return EvaluationResult(
        ats_score=ats_score,
        decision=decision,
        confidence=90.0,
        tech_stack_score=80.0,
        seniority_score=80.0,
        domain_score=80.0,
        clearance_score=80.0,
        overall_fit_score=80.0,
        matched_required_skills=["Python"],
        missing_required_skills=[],
        matched_preferred_skills=[],
        missing_preferred_skills=[],
        hard_gate_found=hard_gate_found,
        risk_flags=[],
        disqualification_reasons=[],
        reasoning_summary="Test reasoning",
        recommendation="Test recommendation",
        top_strengths=[],
        top_gaps=[]
    )

def test_decision_policy_hard_gate():
    res = get_base_eval_result(ats_score=95.0, decision="QUALIFIED", hard_gate_found=True)
    final_decision = normalize_decision(res, fit_threshold=70.0)
    assert final_decision == "DISQUALIFIED"

def test_decision_policy_below_threshold():
    res = get_base_eval_result(ats_score=65.0, decision="QUALIFIED")
    final_decision = normalize_decision(res, fit_threshold=70.0)
    assert final_decision == "DISQUALIFIED"
    assert "LOW_FIT_SCORE" in res.disqualification_reasons

def test_decision_policy_above_threshold():
    res = get_base_eval_result(ats_score=75.0, decision="QUALIFIED")
    final_decision = normalize_decision(res, fit_threshold=70.0)
    assert final_decision == "QUALIFIED"

def test_invalid_decision_becomes_ambiguous():
    res = get_base_eval_result(ats_score=80.0, decision="SUPER_QUALIFIED")
    final_decision = normalize_decision(res, fit_threshold=70.0)
    assert final_decision == "AMBIGUOUS"
    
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

from scripts.run_openclaw_cycle import evaluate_job, is_quota_error, _evaluate_anthropic

def test_unsupported_provider_fails():
    with pytest.raises(SystemExit):
        evaluate_job({}, "resume text", "google", "gemini-pro")

def test_is_quota_error_catches_string_matches():
    e1 = Exception("Rate limit exceeded")
    e2 = Exception("billing details required")
    e3 = Exception("insufficient quota")
    e4 = Exception("server overloaded")
    assert is_quota_error(e1)
    assert is_quota_error(e2)
    assert is_quota_error(e3)
    assert is_quota_error(e4)

def test_is_quota_error_false_positives():
    e = Exception("Connection timeout")
    assert not is_quota_error(e)

# We can mock the anthropic client to test the JSON parser logic inside _evaluate_anthropic
class MockAnthropicResponse:
    def __init__(self, text):
        class ContentBlock:
            def __init__(self, txt):
                self.text = txt
        self.content = [ContentBlock(text)]

class MockAnthropicMessages:
    def __init__(self, mock_response):
        self.mock_response = mock_response
    def create(self, **kwargs):
        return self.mock_response

class MockAnthropicClient:
    def __init__(self, mock_response):
        self.messages = MockAnthropicMessages(mock_response)

def test_anthropic_json_parsing_strips_markdown(monkeypatch):
    import anthropic
    
    mock_json = json.dumps({
        "ats_score": 85,
        "decision": "QUALIFIED",
        "confidence": 95,
        "tech_stack_score": 80,
        "seniority_score": 90,
        "domain_score": 85,
        "clearance_score": 0,
        "overall_fit_score": 85,
        "matched_required_skills": ["Python"],
        "missing_required_skills": [],
        "matched_preferred_skills": [],
        "missing_preferred_skills": [],
        "hard_gate_found": False,
        "risk_flags": [],
        "disqualification_reasons": [],
        "reasoning_summary": "Good fit",
        "recommendation": "Advance",
        "top_strengths": [],
        "top_gaps": []
    })
    
    # Simulate Claude wrapping it in a code block
    mock_response_text = f"```json\n{mock_json}\n```"
    mock_client = MockAnthropicClient(MockAnthropicResponse(mock_response_text))
    
    # Mock Anthropic instantiation to return our mock client
    monkeypatch.setattr("anthropic.Anthropic", lambda api_key: mock_client)
    monkeypatch.setenv("ANTHROPIC_API_KEY", "fake_key")
    
    res = _evaluate_anthropic({}, "resume text", "claude-3", "system", "user")
    
    assert isinstance(res, EvaluationResult)
    assert res.decision == "QUALIFIED"
    assert res.ats_score == 85.0
