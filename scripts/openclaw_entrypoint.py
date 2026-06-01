"""
OpenClaw Entrypoint Wrapper

This script serves as the visible execution layer for the OpenClaw agent/scheduler.
It wraps the underlying Python orchestrator, logging execution status so the OpenClaw 
trigger layer can confirm that a cycle was requested and executed.

Usage:
  python scripts/openclaw_entrypoint.py [--llm-provider PROVIDER] [--llm-model MODEL] [--llm-max-tokens TOKENS] [--llm-temperature TEMP]
"""

import os
import sys
import yaml
import argparse
from dotenv import load_dotenv

# Force UTF-8 stdout on Windows to avoid charmap codec errors with Unicode
if sys.platform == "win32" and hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    sys.stderr.reconfigure(encoding="utf-8", errors="replace")

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
from src.orchestration.openclaw_orchestrator import run_full_cycle

CONFIG_PATH = os.path.join(os.path.dirname(__file__), "..", "config", "openclaw.yaml")

def load_config():
    if not os.path.exists(CONFIG_PATH):
        raise FileNotFoundError(f"Config file not found at {CONFIG_PATH}")
    with open(CONFIG_PATH, "r") as f:
        return yaml.safe_load(f)

def parse_args():
    parser = argparse.ArgumentParser(description="OpenClaw Orchestrator Entrypoint")
    parser.add_argument("--llm-provider", type=str, help="Override LLM provider (e.g. anthropic, openai)")
    parser.add_argument("--llm-model", type=str, help="Override LLM model name")
    parser.add_argument("--llm-max-tokens", type=int, help="Override max output tokens")
    parser.add_argument("--llm-temperature", type=float, help="Override temperature")
    return parser.parse_args()

def main():
    load_dotenv()
    args = parse_args()
    
    # CLI Overrides
    if args.llm_provider:
        os.environ["LLM_PROVIDER"] = args.llm_provider
    if args.llm_model:
        os.environ["LLM_MODEL"] = args.llm_model
    if args.llm_max_tokens is not None:
        os.environ["LLM_MAX_TOKENS"] = str(args.llm_max_tokens)
    if args.llm_temperature is not None:
        os.environ["LLM_TEMPERATURE"] = str(args.llm_temperature)

    print("\n=== OpenClaw Agent Triggered Job Hunt Cycle ===")
    
    try:
        config = load_config()
    except Exception as e:
        print(f"[!] Failed to load OpenClaw configuration: {e}")
        sys.exit(1)
        
    orchestrator_result = run_full_cycle(config)
    
    # Check if verification failed
    ver_res = orchestrator_result.get("verification")
    if ver_res and ver_res["status"] == "failed":
        print("\n[!] Exiting with warning: ATS Match Proof Verification failed.")
        sys.exit(1)

if __name__ == "__main__":
    main()
