import os
import pytest
import sys
from unittest.mock import patch, MagicMock

import importlib.util

def load_module(name, path):
    spec = importlib.util.spec_from_file_location(name, path)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module

entrypoint = load_module("run_cycle", "scripts/run_cycle.py")
check_llm = load_module("check_llm_provider", "scripts/check_llm_provider.py")

@patch.object(entrypoint, "run_full_cycle")
@patch.object(entrypoint, "load_config", return_value={})
def test_entrypoint_cli_overrides(mock_cfg, mock_run):
    mock_run.return_value = {}
    test_args = ["scripts/run_cycle.py", "--llm-provider", "deepseek", "--llm-model", "deepseek-chat", "--llm-max-tokens", "1000", "--llm-temperature", "0.5"]
    with patch.object(sys, 'argv', test_args):
        entrypoint.main()
        
    assert os.environ["LLM_PROVIDER"] == "deepseek"
    assert os.environ["LLM_MODEL"] == "deepseek-chat"
    assert os.environ["LLM_MAX_TOKENS"] == "1000"
    assert os.environ["LLM_TEMPERATURE"] == "0.5"

@patch.object(check_llm, "call_llm_raw")
def test_check_llm_dry_run_does_not_call_api(mock_call_llm):
    test_args = ["scripts/check_llm_provider.py", "--dry-run-config", "--llm-provider", "openai", "--llm-model", "gpt-4"]
    with patch.object(sys, 'argv', test_args):
        with patch.dict(os.environ, {"OPENAI_API_KEY": "test-key"}):
            with pytest.raises(SystemExit) as e:
                check_llm.main()
            assert e.value.code == 0
    
    mock_call_llm.assert_not_called()

@patch.object(check_llm, "call_llm_raw")
def test_check_llm_live_test_calls_api(mock_call_llm):
    mock_call_llm.return_value = '{"status": "success"}'
    test_args = ["scripts/check_llm_provider.py", "--live-test", "--llm-provider", "openai", "--llm-model", "gpt-4"]
    with patch.object(sys, 'argv', test_args):
        with patch.dict(os.environ, {"OPENAI_API_KEY": "test-key"}):
            check_llm.main()
    
    mock_call_llm.assert_called_once()

@patch.object(check_llm, "call_llm_raw")
def test_check_llm_quota_error_handling(mock_call_llm):
    class DummyQuotaError(Exception):
        pass
    
    mock_call_llm.side_effect = DummyQuotaError("429 Too Many Requests")
    test_args = ["scripts/check_llm_provider.py", "--live-test", "--llm-provider", "openai", "--llm-model", "gpt-4"]
    
    with patch.object(check_llm, "is_quota_error", return_value=True):
        with patch.object(sys, 'argv', test_args):
            with patch.dict(os.environ, {"OPENAI_API_KEY": "test-key"}):
                with patch("builtins.print") as mock_print:
                    with pytest.raises(SystemExit) as e:
                        check_llm.main()
                    assert e.value.code == 1
                    
                    found_msg = False
                    for call in mock_print.call_args_list:
                        if "Provider route reached successfully, but the provider rejected the request due to quota" in str(call):
                            found_msg = True
                            break
                    assert found_msg
