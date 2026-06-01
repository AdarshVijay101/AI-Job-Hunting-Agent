# OpenClaw Execution Layer

This document explains the boundary between the OpenClaw agent and the underlying Python pipeline, and how to execute the system automatically.

## Understanding the Layers

*   **OpenClaw Agent / Scheduler**: This is the top-level trigger mechanism. It doesn't know *how* to evaluate a resume or scrape a website; its only job is to say "It's time to run the job hunt cycle" and call the entrypoint script.
*   **Python Orchestrator**: The backend `src/orchestration/openclaw_orchestrator.py` module. This is the brain that executes the pipeline steps in order (Fetch -> Dedup -> Insert -> Prefilter -> Evaluate -> Verify -> Notify).
*   **LLM Evidence Extraction**: A specific step inside the Python Orchestrator where the configured LLM provider/model is called strictly to parse text and extract structured JSON proof.
*   **Supabase Backend**: The database layer that stores the fetched jobs, the extracted proof rows, and the computed scores, exposing them securely to the dashboard via SQL views.

## How the Cycle is Triggered Manually

You can manually trigger the OpenClaw execution layer by running the entrypoint wrapper:

```bash
python scripts/openclaw_entrypoint.py
```

Under Windows Subsystem for Linux (WSL), use the explicit path:
```bash
wsl --cd "/mnt/d/DATA ENGINEER/PROJECTS/job-hunt-agent" .venv_wsl/bin/python scripts/openclaw_entrypoint.py
```

## How the Cycle is Triggered Automatically (Scheduling)

To run the pipeline continuously without manual intervention, you must configure a scheduler to call `scripts/openclaw_entrypoint.py`.

### Option A: OpenClaw Scheduler (Recommended)
If your environment has a native OpenClaw scheduler installed, configure its CRON expression (e.g., `0 */4 * * *` for every 4 hours) to execute:
`python scripts/openclaw_entrypoint.py`

### Option B: WSL Cron (Linux Fallback)
1. Open WSL terminal.
2. Type `crontab -e`.
3. Add a line to run the script every 6 hours and append logs to a file:
```bash
0 */6 * * * cd "/mnt/d/DATA ENGINEER/PROJECTS/job-hunt-agent" && .venv_wsl/bin/python scripts/openclaw_entrypoint.py >> logs/openclaw_cron.log 2>&1
```

### Option C: Windows Task Scheduler (Windows Fallback)
1. Open Windows Task Scheduler.
2. Create a Basic Task -> Daily -> Repeat every X hours.
3. Action: Start a Program.
4. Program/script: `wsl.exe`
5. Add arguments: `--cd "/mnt/d/DATA ENGINEER/PROJECTS/job-hunt-agent" .venv_wsl/bin/python scripts/openclaw_entrypoint.py`

## How to Verify OpenClaw Actually Ran

When OpenClaw runs the entrypoint, the standard output (stdout) will explicitly state its presence and the progression of the backend orchestrator:

```text
=== OpenClaw Agent Triggered Job Hunt Cycle ===
=== Starting OpenClaw Orchestrator ===
[1] Fetching jobs...
[2] Deduplicating...
[3] Inserting new jobs...
[4] Running prefilter...
[5] Running evaluation...
[6] Running verification gate...
[7] Exporting & Notifying...

=== OpenClaw Orchestration Summary ===
Fetched              : X
Duplicates           : Y
Inserted             : Z
...
```

If you are using a scheduler like `cron`, this output will be piped directly into your log files (e.g. `logs/openclaw_cron.log`). If you are running it manually in the terminal, it will stream to your console.
