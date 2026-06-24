"""
JHA Pipeline Cycle Runner
"""

import argparse
import logging
import os
import sys
import uuid
from dotenv import load_dotenv

# Force UTF-8 stdout on Windows to avoid charmap codec errors with Unicode
if sys.platform == "win32" and hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    sys.stderr.reconfigure(encoding="utf-8", errors="replace")

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
load_dotenv()

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)-5s] %(message)s",
    datefmt="%Y-%m-%d %H:%M:%S",
)
logger = logging.getLogger(__name__)

from src.orchestration.pipeline_orchestrator import run_full_cycle, validate_user_readiness
from src.config_loader import load_config as _load_db_config
from src.db import get_supabase_client


def _resolve_user_id() -> str:
    raw = os.getenv("PIPELINE_USER_ID", "").strip()
    if not raw:
        raise ValueError(
            "PIPELINE_USER_ID is not set in .env. "
            "Set it to the Supabase Auth UUID of the account that owns this pipeline run."
        )
    try:
        uid = str(uuid.UUID(raw))
    except ValueError:
        raise ValueError(f"PIPELINE_USER_ID '{raw}' is not a valid UUID.")

    client = get_supabase_client()
    try:
        resp = client.auth.admin.get_user_by_id(uid)
        if not resp or not resp.user:
            raise ValueError(f"PIPELINE_USER_ID '{uid}' does not exist in auth.users.")
    except Exception as e:
        if "does not exist" in str(e) or isinstance(e, ValueError):
            raise
        raise ValueError(f"Could not verify PIPELINE_USER_ID '{uid}': {e}")

    return uid


def main():
    parser = argparse.ArgumentParser(description="JHA Pipeline Runner")
    parser.add_argument("--skip-fetch", action="store_true", help="Skip fetch/dedup/insert/prefilter; go straight to evaluation")
    parser.add_argument("--llm-provider", type=str, help="Override LLM provider (e.g. anthropic, openai)")
    parser.add_argument("--llm-model", type=str, help="Override LLM model name")
    parser.add_argument("--llm-max-tokens", type=int, help="Override max output tokens")
    parser.add_argument("--llm-temperature", type=float, help="Override temperature")
    parser.add_argument("--user-id", type=str, default=None, help="Supabase Auth UUID — overrides PIPELINE_USER_ID env var")
    args = parser.parse_args()

    if args.user_id:
        os.environ["PIPELINE_USER_ID"] = args.user_id
    if args.llm_provider:
        os.environ["LLM_PROVIDER"] = args.llm_provider
    if args.llm_model:
        os.environ["LLM_MODEL"] = args.llm_model
    if args.llm_max_tokens is not None:
        os.environ["LLM_MAX_TOKENS"] = str(args.llm_max_tokens)
    if args.llm_temperature is not None:
        os.environ["LLM_TEMPERATURE"] = str(args.llm_temperature)

    user_id = _resolve_user_id()
    logger.info("[uid:%s] cycle starting", user_id[:8])

    try:
        validate_user_readiness(user_id)
    except ValueError as e:
        logger.error("%s", e)
        sys.exit(1)

    config = _load_db_config("pipeline", user_id)
    try:
        orchestrator_result = run_full_cycle(config, user_id, skip_fetch=args.skip_fetch)
    except Exception as e:
        logger.error("uncaught exception: %s", e)
        sys.exit(1)

    ver_res = orchestrator_result.get("verification")
    if ver_res and ver_res["status"] == "failed":
        logger.warning("ATS match proof verification failed — check logs above")
        sys.exit(1)

if __name__ == "__main__":
    main()
