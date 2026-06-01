# OpenClaw-Native Cron Orchestration

This guide outlines how to configure and run the OpenClaw-native cron scheduler to orchestrate the job harvest cycle.

## Architecture

The orchestration flows as follows:

```
[OpenClaw Gateway / Cron] (runs in WSL background)
        ↓ (every 4 hours)
[scripts/openclaw_job_harvest_entrypoint.sh] (bash wrapper)
        ↓
[scripts/run_openclaw_cycle.py] (python cycle manager)
        ↓
[scripts/run_pipeline.py] (Team 1 pipeline)
        ↓
[Supabase / LLM / Exports / Notifications]
```

## Setup & Execution

### 1. Requirements
All OpenClaw commands and background gateway tasks must be run inside **WSL (Windows Subsystem for Linux)**, not Windows PowerShell.

### 2. Verify OpenClaw Installation
Verify that the `openclaw` CLI is working inside WSL:
```bash
openclaw status
openclaw health
openclaw cron --help
```
*(Note: If `openclaw` is not recognized initially, ensure `/home/adarsh/.npm-global/bin` is added to your shell's `PATH`.)*

### 3. Run Gateway
Ensure the OpenClaw Gateway service is running in WSL:
```bash
openclaw gateway run --force
```

### 4. Manual Entrypoint Test
You can trigger one run of the job harvest cycle manually to verify paths and permissions:
```bash
bash scripts/openclaw_job_harvest_entrypoint.sh
```
Verify logs are being written correctly:
```bash
tail -f logs/openclaw_job_harvest.log
```

### 5. Register the Cron Job
To schedule the job harvest cycle to run automatically every 4 hours, register the cron task inside OpenClaw:
```bash
bash scripts/register_openclaw_job_harvest_cron.sh
```

This will call:
```bash
openclaw cron add \
  --name job-harvest-cycle \
  --every 4h \
  --message "Execute the job harvest cycle entrypoint at /path/to/scripts/openclaw_job_harvest_entrypoint.sh" \
  --tools exec
```

### 6. Verify Cron Status
List your registered cron jobs:
```bash
openclaw cron list
```
You should see `job-harvest-cycle` registered with a status of `idle` and `isolated` session target.

### 7. Triggering and Debugging
If you want to trigger the cron job immediately for testing:
```bash
# Locate the ID of your cron job from 'openclaw cron list'
openclaw cron run <job-id>
```
You can inspect the execution history and logs:
```bash
openclaw cron runs
tail -f logs/openclaw_job_harvest.log
```
