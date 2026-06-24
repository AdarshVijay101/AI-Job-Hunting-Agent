"""
Full pipeline: fetch → dedup → insert → prefilter
Usage:
  python scripts/run_pipeline.py               # normal run
  python scripts/run_pipeline.py --reprocess   # re-run prefilter on all jobs
"""

import logging
import os
import sys
import uuid

from dotenv import load_dotenv

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
load_dotenv()

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)-5s] %(message)s",
    datefmt="%Y-%m-%d %H:%M:%S",
)
logger = logging.getLogger(__name__)

from src.db import get_supabase_client
from src.fetch.apify_client import fetch_jobs
from src.pipeline.deduplicator import deduplicate
from src.pipeline.inserter import insert_jobs
from src.pipeline.pre_filter import run_prefilter
from src.orchestration.pipeline_orchestrator import validate_user_readiness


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

    # Confirm the UUID exists in auth.users via the admin API (requires service role key).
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


reprocess = "--reprocess" in sys.argv

logger.info("=== Job Harvest Pipeline ===")

user_id = _resolve_user_id()
logger.info("[uid:%s] pipeline starting", user_id[:8])

try:
    validate_user_readiness(user_id)
except ValueError as e:
    logger.error("%s", e)
    sys.exit(1)

logger.info("[%s] [1/4] fetching from Apify", user_id[:8])
jobs = fetch_jobs(user_id)

logger.info("[%s] [2/4] deduplicating", user_id[:8])
new_jobs, duplicates = deduplicate(jobs, user_id)

logger.info("[%s] [3/4] inserting new jobs", user_id[:8])
inserted, errors = insert_jobs(new_jobs, user_id)

logger.info("[%s] [4/4] running pre-filter", user_id[:8])
counts = run_prefilter(user_id, reprocess=reprocess)

logger.info(
    "[%s] === run complete === fetched=%d duplicates=%d inserted=%d "
    "pass=%d ambiguous=%d discard=%d errors=%d",
    user_id[:8], len(jobs), len(duplicates), inserted,
    counts["pass"], counts["ambiguous"], counts["discard"], errors + counts["error"],
)
