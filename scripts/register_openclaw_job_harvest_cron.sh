#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "${SCRIPT_DIR}/.." && pwd)"
ENTRYPOINT="${REPO_ROOT}/scripts/openclaw_job_harvest_entrypoint.sh"
LOG_DIR="${REPO_ROOT}/logs"
CRON_HELP_FILE="${LOG_DIR}/openclaw_cron_help.txt"

mkdir -p "${LOG_DIR}"

# Robust path resolution for OpenClaw
OPENCLAW_BIN="openclaw"
if ! command -v openclaw >/dev/null 2>&1; then
  if [[ -f "${HOME}/.npm-global/bin/openclaw" ]]; then
    OPENCLAW_BIN="${HOME}/.npm-global/bin/openclaw"
  else
    echo "ERROR: openclaw CLI not found. Run this inside WSL where OpenClaw is installed."
    exit 1
  fi
fi

echo "[OpenClaw] Running doctor --fix to normalize cron storage..."
"${OPENCLAW_BIN}" doctor --fix || true

if [[ ! -f "${ENTRYPOINT}" ]]; then
  echo "ERROR: entrypoint not found at ${ENTRYPOINT}"
  exit 1
fi

chmod +x "${ENTRYPOINT}"

echo "[OpenClaw] Capturing cron help..."
"${OPENCLAW_BIN}" cron --help | tee "${CRON_HELP_FILE}"

echo ""
echo "[OpenClaw] Registering cron job..."
echo "Job name: job-harvest-cycle"
echo "Schedule: every 4 hours"
echo "Command/Entrypoint: ${ENTRYPOINT}"

# Register the job. We use --every 4h and --message payload to trigger the script.
# We also use --tools exec to ensure OpenClaw has authorization to execute the local script.
"${OPENCLAW_BIN}" cron add \
  --name job-harvest-cycle \
  --every 4h \
  --message "Execute the job harvest cycle entrypoint at ${ENTRYPOINT}" \
  --tools exec

echo ""
echo "[OpenClaw] Active cron jobs:"
"${OPENCLAW_BIN}" cron list
