import os
import sys
import json
import argparse
from dotenv import load_dotenv

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
from src.llm.llm_client import call_llm_raw
from src.orchestration.openclaw_orchestrator import is_quota_error

def parse_args():
    parser = argparse.ArgumentParser(description="Check LLM Provider configuration")
    parser.add_argument("--llm-provider", type=str, help="Override LLM provider")
    parser.add_argument("--llm-model", type=str, help="Override LLM model name")
    parser.add_argument("--llm-max-tokens", type=int, help="Override max output tokens")
    parser.add_argument("--llm-temperature", type=float, help="Override temperature")
    parser.add_argument("--dry-run-config", action="store_true", help="Print config and check keys without calling the provider")
    parser.add_argument("--live-test", action="store_true", help="Make a tiny JSON test call to the provider")
    return parser.parse_args()

def check_keys_for_provider(provider: str) -> bool:
    if provider == "anthropic" and not os.getenv("ANTHROPIC_API_KEY"):
        print("[!] Missing ANTHROPIC_API_KEY")
        return False
    elif provider == "openai" and not os.getenv("OPENAI_API_KEY"):
        print("[!] Missing OPENAI_API_KEY")
        return False
    elif provider == "deepseek" and not os.getenv("DEEPSEEK_API_KEY"):
        print("[!] Missing DEEPSEEK_API_KEY")
        return False
    elif provider == "qwen" and not os.getenv("QWEN_API_KEY"):
        print("[!] Missing QWEN_API_KEY")
        return False
    elif provider in ["openai_compatible", "groq", "nvidia"] and (not os.getenv("OPENAI_COMPATIBLE_API_KEY") and not os.getenv(f"{provider.upper()}_API_KEY")):
        print("[!] Missing API key for OpenAI-compatible provider. Need OPENAI_COMPATIBLE_API_KEY or provider-specific key.")
        return False
    # Ollama has a default base URL, no key needed
    return True

def main():
    load_dotenv()
    args = parse_args()
    
    if not args.dry_run_config and not args.live_test:
        print("Please specify either --dry-run-config or --live-test")
        sys.exit(1)

    if args.llm_provider:
        os.environ["LLM_PROVIDER"] = args.llm_provider
    if args.llm_model:
        os.environ["LLM_MODEL"] = args.llm_model

    provider = os.getenv("LLM_PROVIDER", "openai").lower()
    model = os.getenv("LLM_MODEL", "gpt-4o")
    
    print("=== LLM Provider Diagnostics ===")
    print(f"Active Provider: {provider}")
    print(f"Active Model:    {model}")
    print("--------------------------------")
    
    if not check_keys_for_provider(provider):
        sys.exit(1)
        
    print("[OK] Required keys/URL present.")

    if args.dry_run_config:
        print("[OK] Dry run complete. No tokens spent.")
        sys.exit(0)

    if args.live_test:
        system_prompt = "You are a test bot. Output strict JSON only. Do not use markdown fences. Do not output prose."
        user_prompt = "Return a JSON object with a single key 'status' set to 'success'."
        
        print("Making a tiny JSON-only test call...")
        try:
            raw_text = call_llm_raw(
                system_prompt=system_prompt,
                user_prompt=user_prompt,
                provider=provider,
                model=model,
                max_tokens=100,
                temperature=0.0
            )
            
            clean_text = raw_text.strip()
            if clean_text.startswith("```json"):
                clean_text = clean_text[7:]
            elif clean_text.startswith("```"):
                clean_text = clean_text[3:]
            if clean_text.endswith("```"):
                clean_text = clean_text[:-3]
            clean_text = clean_text.strip()
            
            data = json.loads(clean_text)
            print("Success! Response parsed as valid JSON:")
            print(json.dumps(data, indent=2))
            
            if data.get("status") == "success":
                print("\n[OK] Diagnostic check passed.")
            else:
                print("\n[!] JSON parsed successfully, but content was unexpected.")
                
        except json.JSONDecodeError:
            print(f"\n[X] Failed to parse response as JSON. Raw output:\n{raw_text}")
            sys.exit(1)
        except Exception as e:
            if is_quota_error(e):
                print(f"\n[X] Connection or provider error:\n{str(e)}")
                print("\nProvider route reached successfully, but the provider rejected the request due to quota/billing/rate-limit. This is not a backend routing failure.")
                sys.exit(1)
            else:
                print(f"\n[X] Connection or provider error:\n{str(e)}")
                sys.exit(1)

if __name__ == "__main__":
    main()
