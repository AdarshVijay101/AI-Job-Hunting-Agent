import os
import pytest
from unittest.mock import patch, MagicMock
from src.llm.llm_client import call_llm_raw

def test_unsupported_provider():
    with pytest.raises(ValueError, match="Unsupported LLM provider"):
        call_llm_raw("sys", "user", "unknown", "model", 100)

@patch("src.llm.llm_client._call_anthropic")
def test_anthropic_routing(mock_anthropic):
    mock_anthropic.return_value = "response"
    result = call_llm_raw("sys", "user", "anthropic", "claude-3-5-sonnet", 100, 0.5)
    mock_anthropic.assert_called_once_with("claude-3-5-sonnet", "sys", "user", 100, 0.5)
    assert result == "response"

@patch("src.llm.llm_client._call_openai")
def test_openai_routing(mock_openai):
    mock_openai.return_value = "response"
    with patch.dict(os.environ, {"OPENAI_API_KEY": "test-key"}):
        result = call_llm_raw("sys", "user", "openai", "gpt-4", 100, 0.5)
        mock_openai.assert_called_once_with("gpt-4", "sys", "user", 100, 0.5, base_url=None, api_key="test-key")
        assert result == "response"

@patch("src.llm.llm_client._call_openai")
def test_deepseek_routing(mock_openai):
    mock_openai.return_value = "response"
    with patch.dict(os.environ, {"DEEPSEEK_API_KEY": "test-key"}):
        result = call_llm_raw("sys", "user", "deepseek", "deepseek-coder", 100, 0.5)
        mock_openai.assert_called_once_with("deepseek-coder", "sys", "user", 100, 0.5, base_url="https://api.deepseek.com", api_key="test-key")
        assert result == "response"

@patch("src.llm.llm_client._call_ollama")
def test_ollama_routing(mock_ollama):
    mock_ollama.return_value = "response"
    with patch.dict(os.environ, {"OLLAMA_BASE_URL": "http://test:11434"}):
        result = call_llm_raw("sys", "user", "ollama", "qwen2", 100, 0.5)
        mock_ollama.assert_called_once_with("qwen2", "sys", "user", "http://test:11434", 0.5)
        assert result == "response"

@patch("src.llm.llm_client._call_openai")
def test_openai_compatible_routing(mock_openai):
    mock_openai.return_value = "response"
    with patch.dict(os.environ, {"OPENAI_COMPATIBLE_API_KEY": "test-key", "OPENAI_COMPATIBLE_BASE_URL": "http://custom"}):
        result = call_llm_raw("sys", "user", "openai_compatible", "model", 100, 0.5)
        mock_openai.assert_called_once_with("model", "sys", "user", 100, 0.5, base_url="http://custom", api_key="test-key")
        assert result == "response"

def test_missing_api_key_raises_error():
    with patch.dict(os.environ, {}, clear=True):
        with pytest.raises(ValueError, match="API Key is missing"):
            call_llm_raw("sys", "user", "openai", "model", 100)
