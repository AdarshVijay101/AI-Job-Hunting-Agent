#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "${SCRIPT_DIR}/.." && pwd)"
LOG_DIR="${REPO_ROOT}/logs"
LOG_FILE="${LOG_DIR}/openclaw_job_harvest.log"
PYTHON_BIN="${REPO_ROOT}/.venv/bin/python"
if [[ ! -x "${REPO_ROOT}/.venv/bin/pip" && -x "${REPO_ROOT}/.venv_wsl/bin/pip" ]]; then
  PYTHON_BIN="${REPO_ROOT}/.venv_wsl/bin/python"
fi
CYCLE_SCRIPT="${REPO_ROOT}/scripts/run_openclaw_cycle.py"

mkdir -p "${LOG_DIR}"

{
  echo "============================================================"
  echo "[OpenClaw Job Harvest] START $(date -Iseconds)"
  echo "[OpenClaw Job Harvest] Repo: ${REPO_ROOT}"

  cd "${REPO_ROOT}"

  if [[ ! -f "${REPO_ROOT}/.env" ]]; then
    echo "[OpenClaw Job Harvest] ERROR: .env file not found at ${REPO_ROOT}/.env"
    exit 1
  fi

  if [[ ! -x "${PYTHON_BIN}" ]]; then
    echo "[OpenClaw Job Harvest] ERROR: Python venv not found at ${PYTHON_BIN}"
    echo "[OpenClaw Job Harvest] Run: python -m venv .venv && .venv/bin/python -m pip install -r requirements.txt"
    exit 1
  fi

  if [[ ! -f "${CYCLE_SCRIPT}" ]]; then
    echo "[OpenClaw Job Harvest] ERROR: Cycle script not found at ${CYCLE_SCRIPT}"
    exit 1
  fi

  "${PYTHON_BIN}" "${CYCLE_SCRIPT}"

  echo "[OpenClaw Job Harvest] END $(date -Iseconds)"
  echo "============================================================"
} >> "${LOG_FILE}" 2>&1
