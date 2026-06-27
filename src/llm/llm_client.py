import os
import requests
import json
import asyncio


def _inline_refs(schema: dict) -> dict:
    """Resolve all $ref pointers in a JSON Schema by inlining $defs."""
    defs = schema.pop("$defs", {})
    if not defs:
        return schema

    def resolve(obj):
        if isinstance(obj, dict):
            if "$ref" in obj:
                ref_key = obj["$ref"].split("/")[-1]
                return resolve(dict(defs[ref_key]))
            return {k: resolve(v) for k, v in obj.items()}
        if isinstance(obj, list):
            return [resolve(i) for i in obj]
        return obj

    return resolve(schema)


def build_response_format(pydantic_model) -> dict:
    """Build an OpenAI-compatible json_schema response_format from a Pydantic model."""
    schema = pydantic_model.model_json_schema()
    schema = _inline_refs(schema)
    schema.pop("title", None)
    return {
        "type": "json_schema",
        "json_schema": {
            "name": "llm_evaluation_response",
            "strict": False,
            "schema": schema,
        },
    }


def call_llm_raw(system_prompt: str, user_prompt: str, provider: str, model: str, max_tokens: int, temperature: float = 0.0, response_format: dict | None = None) -> str:
    """
    Provider-neutral LLM client that routes to the appropriate backend API.
    All providers return raw text (which is expected to be JSON string from the system prompt).
    """
    provider = provider.lower()
    
    if provider == "anthropic":
        return _call_anthropic(model, system_prompt, user_prompt, max_tokens, temperature)
    elif provider == "openai":
        return _call_openai(model, system_prompt, user_prompt, max_tokens, temperature, base_url=None, api_key=os.getenv("OPENAI_API_KEY"), response_format=response_format)
    elif provider == "deepseek":
        api_key = os.getenv("DEEPSEEK_API_KEY")
        return _call_openai(model, system_prompt, user_prompt, max_tokens, temperature, base_url="https://api.deepseek.com", api_key=api_key, response_format=response_format)
    elif provider == "qwen":
        api_key = os.getenv("QWEN_API_KEY")
        return _call_openai(model, system_prompt, user_prompt, max_tokens, temperature, base_url="https://dashscope.aliyuncs.com/compatible-mode/v1", api_key=api_key, response_format=response_format)
    elif provider == "ollama":
        base_url = os.getenv("OLLAMA_BASE_URL", "http://localhost:11434")
        return _call_ollama(model, system_prompt, user_prompt, base_url, temperature)
    elif provider in ["openai_compatible", "groq", "nvidia"]:
        base_url = os.getenv("OPENAI_COMPATIBLE_BASE_URL")
        api_key = os.getenv("OPENAI_COMPATIBLE_API_KEY") or os.getenv(f"{provider.upper()}_API_KEY")
        if provider == "groq" and not base_url:
            base_url = "https://api.groq.com/openai/v1"
        if provider == "nvidia" and not base_url:
            base_url = "https://integrate.api.nvidia.com/v1"
        return _call_openai(model, system_prompt, user_prompt, max_tokens, temperature, base_url=base_url, api_key=api_key, response_format=response_format)
    else:
        raise ValueError(f"Unsupported LLM provider: '{provider}'")


def _call_anthropic(model: str, system_prompt: str, user_prompt: str, max_tokens: int, temperature: float) -> str:
    api_key = os.getenv("ANTHROPIC_API_KEY")
    if not api_key:
        raise ValueError("ANTHROPIC_API_KEY is not set.")
    from anthropic import Anthropic
    client = Anthropic(api_key=api_key)
    response = client.messages.create(
        model=model,
        max_tokens=max_tokens,
        temperature=temperature,
        system=system_prompt,
        messages=[{"role": "user", "content": user_prompt}],
    )
    return response.content[0].text


def _call_openai(model: str, system_prompt: str, user_prompt: str, max_tokens: int, temperature: float, base_url: str = None, api_key: str = None, response_format: dict | None = None) -> str:
    if not api_key:
        raise ValueError("API Key is missing for the requested OpenAI-compatible provider.")
    from openai import OpenAI
    client = OpenAI(api_key=api_key, base_url=base_url)
    kwargs = dict(
        model=model,
        max_tokens=max_tokens,
        temperature=temperature,
        messages=[
            {"role": "system", "content": system_prompt},
            {"role": "user", "content": user_prompt},
        ],
    )
    if response_format:
        kwargs["response_format"] = response_format
    completion = client.chat.completions.create(**kwargs)
    return completion.choices[0].message.content


async def call_llm_raw_async(system_prompt: str, user_prompt: str, provider: str, model: str, max_tokens: int, temperature: float = 0.0, response_format: dict | None = None) -> str:
    """Async version of call_llm_raw. Routes to async helpers for supported providers."""
    provider = provider.lower()

    if provider == "anthropic":
        return await _call_anthropic_async(model, system_prompt, user_prompt, max_tokens, temperature)
    elif provider == "openai":
        return await _call_openai_async(model, system_prompt, user_prompt, max_tokens, temperature, base_url=None, api_key=os.getenv("OPENAI_API_KEY"), response_format=response_format)
    elif provider == "deepseek":
        api_key = os.getenv("DEEPSEEK_API_KEY")
        return await _call_openai_async(model, system_prompt, user_prompt, max_tokens, temperature, base_url="https://api.deepseek.com", api_key=api_key, response_format=response_format)
    elif provider == "qwen":
        api_key = os.getenv("QWEN_API_KEY")
        return await _call_openai_async(model, system_prompt, user_prompt, max_tokens, temperature, base_url="https://dashscope.aliyuncs.com/compatible-mode/v1", api_key=api_key, response_format=response_format)
    elif provider == "ollama":
        base_url = os.getenv("OLLAMA_BASE_URL", "http://localhost:11434")
        return await asyncio.get_event_loop().run_in_executor(None, lambda: _call_ollama(model, system_prompt, user_prompt, base_url, temperature))
    elif provider in ["openai_compatible", "groq", "nvidia"]:
        base_url = os.getenv("OPENAI_COMPATIBLE_BASE_URL")
        api_key = os.getenv("OPENAI_COMPATIBLE_API_KEY") or os.getenv(f"{provider.upper()}_API_KEY")
        if provider == "groq" and not base_url:
            base_url = "https://api.groq.com/openai/v1"
        if provider == "nvidia" and not base_url:
            base_url = "https://integrate.api.nvidia.com/v1"
        return await _call_openai_async(model, system_prompt, user_prompt, max_tokens, temperature, base_url=base_url, api_key=api_key, response_format=response_format)
    else:
        raise ValueError(f"Unsupported LLM provider: '{provider}'")


async def _call_anthropic_async(model: str, system_prompt: str, user_prompt: str, max_tokens: int, temperature: float) -> str:
    api_key = os.getenv("ANTHROPIC_API_KEY")
    if not api_key:
        raise ValueError("ANTHROPIC_API_KEY is not set.")
    from anthropic import AsyncAnthropic
    client = AsyncAnthropic(api_key=api_key)
    response = await client.messages.create(
        model=model,
        max_tokens=max_tokens,
        temperature=temperature,
        system=system_prompt,
        messages=[{"role": "user", "content": user_prompt}],
    )
    return response.content[0].text


async def _call_openai_async(model: str, system_prompt: str, user_prompt: str, max_tokens: int, temperature: float, base_url: str = None, api_key: str = None, response_format: dict | None = None) -> str:
    if not api_key:
        raise ValueError("API Key is missing for the requested OpenAI-compatible provider.")
    from openai import AsyncOpenAI
    client = AsyncOpenAI(api_key=api_key, base_url=base_url)
    kwargs = dict(
        model=model,
        max_tokens=max_tokens,
        temperature=temperature,
        messages=[
            {"role": "system", "content": system_prompt},
            {"role": "user", "content": user_prompt},
        ],
    )
    if response_format:
        kwargs["response_format"] = response_format
    completion = await client.chat.completions.create(**kwargs)
    return completion.choices[0].message.content


def _call_ollama(model: str, system_prompt: str, user_prompt: str, base_url: str, temperature: float) -> str:
    url = f"{base_url.rstrip('/')}/api/chat"
    payload = {
        "model": model,
        "messages": [
            {"role": "system", "content": system_prompt},
            {"role": "user", "content": user_prompt}
        ],
        "options": {
            "temperature": temperature
        },
        "stream": False
    }
    
    try:
        response = requests.post(url, json=payload, timeout=60)
        response.raise_for_status()
        data = response.json()
        return data.get("message", {}).get("content", "")
    except requests.exceptions.RequestException as e:
        raise RuntimeError(f"Ollama connection failed: {str(e)}")
