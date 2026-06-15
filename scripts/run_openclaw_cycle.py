"""
OpenClaw Cycle Runner
Refactored to use the new Orchestrator module.
"""

import argparse
import os
import sys
import yaml
from dotenv import load_dotenv

# Force UTF-8 stdout on Windows to avoid charmap codec errors with Unicode
if sys.platform == "win32" and hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    sys.stderr.reconfigure(encoding="utf-8", errors="replace")

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
from src.orchestration.openclaw_orchestrator import run_full_cycle

load_dotenv()

CONFIG_PATH = os.path.join(os.path.dirname(__file__), "..", "config", "openclaw.yaml")

def load_config():
    if not os.path.exists(CONFIG_PATH):
        raise FileNotFoundError(f"Config file not found at {CONFIG_PATH}")
    with open(CONFIG_PATH, "r") as f:
        return yaml.safe_load(f)

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--skip-fetch", action="store_true", help="Skip fetch/dedup/insert/prefilter; go straight to evaluation")
    args = parser.parse_args()

    config = load_config()
    try:
        orchestrator_result = run_full_cycle(config, skip_fetch=args.skip_fetch)
    except Exception as e:
        print(f"\n[!] Uncaught exception: {e}")
        from src.orchestration.openclaw_orchestrator import _notify_telegram
        _notify_telegram(config, f"❌ Pipeline crashed\n{type(e).__name__}: {e}")
        sys.exit(1)

    # Check if verification failed
    ver_res = orchestrator_result.get("verification")
    if ver_res and ver_res["status"] == "failed":
        print("\n[!] Exiting with warning: ATS Match Proof Verification failed.")
        sys.exit(1)
        
if __name__ == "__main__":
    main()
