# LLM Provider Configuration

The OpenClaw ATS Engine is completely LLM provider-neutral. It supports switching between cloud providers (Anthropic, OpenAI, DeepSeek, etc.) and local models (Ollama) purely via configuration, without changing any application code.

## 1. Dashboard Does Not Need LLM Keys
**Important**: The frontend dashboard reads exclusively from Supabase SQL views. It should **never** be provided with an LLM API key, nor does it make LLM calls itself. The backend orchestrator is the only system component that communicates with an LLM.

## 2. Configuration (`.env`)
The backend operator chooses the LLM provider/model. This can be configured in the `.env` file or overridden via runtime CLI flags.

*   `qwen`: Uses `QWEN_API_KEY`. Automatically configures the DashScope API endpoint.
*   `ollama`: Uses `OLLAMA_BASE_URL` to run inferences entirely locally (no cloud API key required).
*   `groq`: Uses `GROQ_API_KEY` (or `OPENAI_COMPATIBLE_API_KEY`). Automatically configures Groq's OpenAI-compatible endpoint.
*   `nvidia`: Uses `NVIDIA_API_KEY` (or `OPENAI_COMPATIBLE_API_KEY`). Automatically configures NVIDIA's OpenAI-compatible endpoint.
*   `openai_compatible`: An escape hatch for any other provider (e.g., Together, OpenRouter). Requires setting both `OPENAI_COMPATIBLE_API_KEY` and `OPENAI_COMPATIBLE_BASE_URL`.

* **`.env` is strictly private**. It contains your actual API keys and must NEVER be committed to version control or shared.
* **`.env.example` is safe to share**. It acts as the template for valid keys.

### Example Configuration:
```env
# LLM Provider Configuration
LLM_PROVIDER=anthropic
LLM_MODEL=your-model-here
LLM_MAX_TOKENS=12000
LLM_TEMPERATURE=0

# Place your chosen API key here:
ANTHROPIC_API_KEY=
OPENAI_API_KEY=
DEEPSEEK_API_KEY=
QWEN_API_KEY=
OPENAI_COMPATIBLE_API_KEY=

# Base URLs (Optional, depending on provider)
OPENAI_COMPATIBLE_BASE_URL=
OLLAMA_BASE_URL=http://localhost:11434
```

## 3. Runtime CLI Overrides
You can execute the backend with a specific provider or model without editing the `.env` file by passing CLI arguments to the entrypoint:
```bash
python scripts/openclaw_entrypoint.py --llm-provider openai --llm-model gpt-4o
python scripts/openclaw_entrypoint.py --llm-provider ollama --llm-model qwen2.5:7b
python scripts/openclaw_entrypoint.py --llm-provider anthropic --llm-model claude-3-5-sonnet-20241022
```
These flags override `.env` only for that specific execution.

## 4. Diagnostics
To verify your LLM configuration is working without spending tokens or making live API calls, run:
```bash
python scripts/check_llm_provider.py --dry-run-config
```
You can also test runtime overrides in dry-run mode:
```bash
python scripts/check_llm_provider.py --dry-run-config --llm-provider ollama --llm-model qwen2.5:7b
```

To make a live API call to ensure your API keys have quota, explicitly pass the live test flag (WARNING: spends a tiny amount of tokens, use only as the backend operator):
```bash
python scripts/check_llm_provider.py --live-test
```

## 5. Model Reliability Notice
The OpenClaw Engine relies heavily on the LLM adhering to a strict, complex JSON schema for extracting evidence. 
* **Cloud Models** (like state-of-the-art models or GPT-4o) are highly reliable at returning perfectly structured JSON.
* **Local Models** (via Ollama) may be weaker at adhering to strict JSON constraints depending on their size (e.g. 7B vs 70B parameters) and instruction-tuning. If a local model fails to output valid JSON, the engine will safely catch the failure, mark the evaluation as `failed`, and avoid corrupting the database.

## 6. Zero-Cost Recomputation
Remember that the LLM is merely an extraction engine. If you wish to change scoring behavior (e.g., changing from `strict` to `practical` mode), you do not need to call the LLM again. The `scripts/recompute_ats_decisions.py` utility can recalculate the scores for historical jobs instantly without spending API credits or spinning up Ollama.
