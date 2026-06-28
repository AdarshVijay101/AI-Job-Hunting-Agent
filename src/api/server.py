"""
JHA Pipeline API Server

Lightweight FastAPI server that accepts dashboard-triggered pipeline runs
and spawns them as background subprocesses.

Start:
    source .venv/bin/activate
    uvicorn src.api.server:app --host 127.0.0.1 --port 8001
"""

import logging
import math
import os
import re
import subprocess
import sys
from datetime import datetime, timezone
from zoneinfo import ZoneInfo
from pathlib import Path
from typing import Annotated

from dotenv import load_dotenv
from fastapi import Depends, FastAPI, HTTPException, Security, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from pydantic import BaseModel

from src.db import get_platform_config, get_supabase_client

load_dotenv()

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)-5s] %(message)s",
    datefmt="%Y-%m-%d %H:%M:%S",
)
logger = logging.getLogger(__name__)

PIPELINE_API_SECRET = os.getenv("PIPELINE_API_SECRET", "")
REPO_ROOT = Path(__file__).resolve().parent.parent.parent
_UUID_RE = re.compile(
    r"^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$", re.IGNORECASE
)

# In-memory process tracker — keyed by user_id; entries removed when process exits
_active: dict[str, subprocess.Popen] = {}

app = FastAPI(title="JHA Pipeline API", docs_url=None, redoc_url=None)

_bearer = HTTPBearer()


def _require_secret(
    credentials: Annotated[HTTPAuthorizationCredentials, Security(_bearer)],
) -> None:
    if not PIPELINE_API_SECRET:
        raise HTTPException(
            status.HTTP_500_INTERNAL_SERVER_ERROR,
            "PIPELINE_API_SECRET is not configured on this server",
        )
    if credentials.credentials != PIPELINE_API_SECRET:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Invalid API secret")


class RunRequest(BaseModel):
    user_id: str


def _check_cooldown(last_started_at: str | None, cooldown_minutes: int | None) -> str | None:
    """Return an error message if the user is within the cooldown window, else None."""
    if cooldown_minutes is None or last_started_at is None:
        return None
    cooldown_minutes = int(cooldown_minutes)
    last = datetime.fromisoformat(last_started_at.replace("Z", "+00:00"))
    elapsed = (datetime.now(timezone.utc) - last).total_seconds() / 60
    if elapsed < cooldown_minutes:
        remaining = math.ceil(cooldown_minutes - elapsed)
        return f"Cooldown active — try again in {remaining} minute{'s' if remaining != 1 else ''}"
    return None


def _check_daily_cap(runs_today: int, cap: int | None) -> str | None:
    """Return an error message if the user has hit their daily run cap, else None."""
    if cap is None:
        return None
    if runs_today >= int(cap):
        return f"Daily run limit of {int(cap)} reached — resets at midnight Eastern time"
    return None


def _check_global_cap(active_count: int, cap: int | None) -> str | None:
    """Return an error message if the server-wide concurrent run cap is reached, else None."""
    if cap is None:
        return None
    if active_count >= int(cap):
        return f"Server is at capacity ({int(cap)} concurrent runs) — try again in a few minutes"
    return None


@app.get("/health")
async def health() -> dict:
    return {"status": "ok"}


@app.post(
    "/pipeline/run",
    status_code=status.HTTP_202_ACCEPTED,
    dependencies=[Depends(_require_secret)],
)
async def trigger_run(req: RunRequest) -> dict:
    user_id = req.user_id.strip()

    if not _UUID_RE.match(user_id):
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "user_id must be a valid UUID")

    # Remove finished processes from the tracker
    for uid in list(_active):
        if _active[uid].poll() is not None:
            del _active[uid]

    if user_id in _active:
        raise HTTPException(
            status.HTTP_409_CONFLICT,
            "A pipeline run is already in progress for this user",
        )

    # Global concurrent runs cap — checked before per-user limits so the server-wide
    # memory ceiling is enforced first. Read fresh from DB so operator changes apply
    # immediately without a restart.
    try:
        global_cap = get_platform_config("global_concurrent_runs_cap")
        err = _check_global_cap(len(_active), global_cap)
        if err:
            raise HTTPException(status.HTTP_429_TOO_MANY_REQUESTS, err)
    except HTTPException:
        raise
    except Exception as exc:
        logger.warning("global cap check failed (%s) — allowing run", exc)

    # Per-user cooldown and daily cap — read fresh from DB each trigger so operator
    # changes take effect immediately without a service restart.
    try:
        cooldown_minutes = get_platform_config("per_user_cooldown_minutes")
        daily_cap = get_platform_config("daily_cap_per_user")

        if cooldown_minutes is not None or daily_cap is not None:
            db = get_supabase_client()
            eastern = ZoneInfo("America/New_York")
            today_midnight = datetime.now(eastern).replace(
                hour=0, minute=0, second=0, microsecond=0
            )

            latest_resp = (
                db.table("pipeline_runs")
                .select("started_at")
                .eq("user_id", user_id)
                .order("started_at", desc=True)
                .limit(1)
                .maybe_single()
                .execute()
            )
            last_started_at = latest_resp.data["started_at"] if latest_resp.data else None

            count_resp = (
                db.table("pipeline_runs")
                .select("id", count="exact")
                .eq("user_id", user_id)
                .gte("started_at", today_midnight.isoformat())
                .execute()
            )
            runs_today = count_resp.count or 0

            err = _check_daily_cap(runs_today, daily_cap)
            if err:
                raise HTTPException(status.HTTP_429_TOO_MANY_REQUESTS, err)

            err = _check_cooldown(last_started_at, cooldown_minutes)
            if err:
                raise HTTPException(status.HTTP_429_TOO_MANY_REQUESTS, err)

    except HTTPException:
        raise
    except Exception as exc:
        logger.warning("[%s] run-limit check failed (%s) — allowing run", user_id[:8], exc)

    script = str(REPO_ROOT / "scripts" / "run_cycle.py")
    proc = subprocess.Popen(
        [sys.executable, script, "--user-id", user_id],
        cwd=str(REPO_ROOT),
    )
    _active[user_id] = proc
    logger.info("[%s] pipeline run triggered (pid=%d)", user_id[:8], proc.pid)

    return {"status": "started", "message": "Pipeline run triggered"}
