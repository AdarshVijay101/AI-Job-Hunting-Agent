"""
JHA Pipeline API Server

Lightweight FastAPI server that accepts dashboard-triggered pipeline runs
and spawns them as background subprocesses.

Start:
    source .venv/bin/activate
    uvicorn src.api.server:app --host 127.0.0.1 --port 8001
"""

import logging
import os
import re
import subprocess
import sys
from pathlib import Path
from typing import Annotated

from dotenv import load_dotenv
from fastapi import Depends, FastAPI, HTTPException, Security, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from pydantic import BaseModel

load_dotenv()

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)-5s] %(message)s",
    datefmt="%Y-%m-%d %H:%M:%S",
)
logger = logging.getLogger(__name__)

PIPELINE_API_SECRET = os.getenv("PIPELINE_API_SECRET", "")
PIPELINE_MAX_CONCURRENT_RUNS = int(os.getenv("PIPELINE_MAX_CONCURRENT_RUNS", "2"))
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

    if len(_active) >= PIPELINE_MAX_CONCURRENT_RUNS:
        raise HTTPException(
            status.HTTP_429_TOO_MANY_REQUESTS,
            f"Maximum concurrent runs ({PIPELINE_MAX_CONCURRENT_RUNS}) reached — try again shortly",
        )

    script = str(REPO_ROOT / "scripts" / "run_cycle.py")
    proc = subprocess.Popen(
        [sys.executable, script, "--user-id", user_id],
        cwd=str(REPO_ROOT),
    )
    _active[user_id] = proc
    logger.info("[%s] pipeline run triggered (pid=%d)", user_id[:8], proc.pid)

    return {"status": "started", "message": "Pipeline run triggered"}
