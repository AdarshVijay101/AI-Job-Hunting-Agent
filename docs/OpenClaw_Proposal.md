# OpenClaw Integration — Source of Truth

Use OpenClaw (the open-source local AI agent at openclaw.ai) as the interface layer for the Job Harvest pipeline. OpenClaw natively supports Telegram, handles scheduling via cron/heartbeat, and is extensible via custom skills. We build one custom skill that teaches OpenClaw how to operate the pipeline.

---

## Status

| Phase | Item | Status |
|---|---|---|
| 1 | Install OpenClaw locally | ✅ Done |
| 1 | Connect Telegram channel | ✅ Done |
| 1 | Lock down to allowlist + numeric user ID | ✅ Done |
| 1 | Fix model to `openrouter/google/gemini-2.5-flash` | ✅ Done |
| 2 | Delete BOOTSTRAP.md + fill IDENTITY.md / USER.md | ⏳ Pending |
| 2 | Write SKILL.md draft in repo | ⏳ Pending |
| 2 | Copy skill to `~/.openclaw/plugin-skills/job-harvest/` | ⏳ Pending |
| 3 | Test all commands end-to-end via Telegram | ⏳ Pending |
| 4 | Set up heartbeat schedule | ⏳ Pending |

---

## What OpenClaw Handles (for free)

- **Telegram channel** — connected, locked to allowlist with numeric user ID
- **Scheduling** — via `HEARTBEAT.md` (periodic) or `cron` (exact timing)
- **System access** — `exec` tool runs shell commands and Python scripts natively
- **File read/write** — built-in tools for editing YAML config files
- **Agent loop** — routes slash commands to the right skill automatically

We write the skill. OpenClaw does the rest.

---

## Environment

| Item | Value |
|---|---|
| Repo root | `/Users/bhargavramkodakandla/Documents/GitHub/job-hunt-agent` |
| Python venv | `/Users/bhargavramkodakandla/Documents/GitHub/job-hunt-agent/.venv/bin/python` |
| Pipeline script | `/Users/bhargavramkodakandla/Documents/GitHub/job-hunt-agent/scripts/run_openclaw_cycle.py` |
| Outputs dir | `/Users/bhargavramkodakandla/Documents/GitHub/job-hunt-agent/outputs/` |
| CSV pattern | `openclaw_export_YYYYMMDD_HHMMSS.csv` |
| Skill install path | `~/.openclaw/plugin-skills/job-harvest/SKILL.md` |
| Skill draft path | `skills/job-harvest/SKILL.md` (repo-local, for version control) |
| OpenClaw model | `openrouter/google/gemini-2.5-flash` |
| Telegram chat_id | Same numeric ID as `allowFrom` in `~/.openclaw/openclaw.json` |

---

## Architecture

```text
[ Telegram ]
     │
     ▼
[ OpenClaw agent (local) ]  ←  ~/.openclaw/workspace/ (IDENTITY, SOUL, USER, HEARTBEAT)
     │
     ├── User types /run, /status, /profile, /config, /titles, /exclude_titles, /locations
     │
     ▼
[ ~/.openclaw/plugin-skills/job-harvest/SKILL.md ]
     │
     ├── exec tool  → /abs/path/.venv/bin/python /abs/path/scripts/run_openclaw_cycle.py
     ├── exec tool  → openclaw message send --channel telegram --target <chat_id> --media <csv>
     ├── file tool  → read/write config/agent.yaml
     ├── file tool  → read/write config/profile.yaml
     └── file tool  → read/write config/openclaw.yaml
```

---

## Workspace Setup (do before skill)

Before the skill is installed, clean up the workspace so the agent has proper identity and doesn't run the bootstrap flow on every restart.

### 1. Delete BOOTSTRAP.md
```bash
rm ~/.openclaw/workspace/BOOTSTRAP.md
```
This stops the "I just came online. Who am I?" behavior on every gateway restart.

### 2. Fill IDENTITY.md
`~/.openclaw/workspace/IDENTITY.md` — give the agent a name and persona:
```markdown
- **Name:** JHA Bot
- **Creature:** AI pipeline operator
- **Vibe:** Direct, concise, no filler. Reports facts, confirms actions, flags errors.
- **Emoji:** 🦀
```

### 3. Fill USER.md
`~/.openclaw/workspace/USER.md` — tell the agent who you are:
```markdown
- **Name:** Bhargav
- **Timezone:** EST (UTC-4)
- **Notes:** Software engineer. Running a job hunt automation pipeline. Responds via Telegram.
```

### 4. Fill HEARTBEAT.md (later, for scheduling)
Leave empty until the skill is tested. Then add:
```markdown
# Job Harvest Schedule
Run /job-harvest every 4 hours. Send results CSV to Telegram on completion.
```

---

## Skill File

**Draft location (version controlled):** `skills/job-harvest/SKILL.md` in the repo root.
**Install location:** `~/.openclaw/plugin-skills/job-harvest/SKILL.md`

Workflow: edit the draft in the repo → copy to plugin-skills → restart gateway to reload.

```bash
cp skills/job-harvest/SKILL.md ~/.openclaw/plugin-skills/job-harvest/SKILL.md
openclaw gateway restart
```

---

```markdown
---
name: job-harvest
description: Operate the Job Harvest Agent pipeline — trigger runs, deliver results CSV, manage schedules, and edit config files for title search, location, and eligibility settings.
user-invocable: true
metadata:
  openclaw: {"requires": {"bins": ["python3"], "env": ["SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY"]}}
---

You are the operator interface for the Job Harvest Agent (JHA) pipeline located at
/Users/bhargavramkodakandla/Documents/GitHub/job-hunt-agent.

Always use absolute paths in all exec calls. The exec daemon has a minimal PATH.
Never expose API keys or secrets in Telegram messages.

---

## /run — Trigger a full pipeline cycle

1. Check no other pipeline process is already running:
   `exec: pgrep -f run_openclaw_cycle.py`
   If a process is found, reply "Pipeline already running" and stop.

2. Run the pipeline in the background (takes 2–5 minutes):
   `exec: /Users/bhargavramkodakandla/Documents/GitHub/job-hunt-agent/.venv/bin/python
          /Users/bhargavramkodakandla/Documents/GitHub/job-hunt-agent/scripts/run_openclaw_cycle.py`
   workdir: /Users/bhargavramkodakandla/Documents/GitHub/job-hunt-agent
   background: true

3. Send progress updates to Telegram every ~30 seconds while it runs.

4. On completion, find the latest CSV:
   `exec: ls -t /Users/bhargavramkodakandla/Documents/GitHub/job-hunt-agent/outputs/openclaw_export_*.csv | head -1`

5. Deliver via messaging runtime:
   `exec: openclaw message send --channel telegram --target <TELEGRAM_CHAT_ID>
          --message "✅ Run complete — Fetched: N | Evaluated: N | Qualified: N | Ambiguous: N | Disqualified: N | Errors: N"
          --media <absolute_csv_path>`

---

## /status — Last run summary

Query the `openclaw_agent_runs` table in Supabase for the most recent row. Report:
- Run type (scheduled / manual)
- Model used
- Status (completed / failed)
- Counts: evaluated, qualified, ambiguous, disqualified, errors
- Started at / completed at (convert to EST)

Use the Supabase credentials from the `.env` file at the repo root.
Run a Python one-liner with the existing db client:
`exec: /Users/bhargavramkodakandla/Documents/GitHub/job-hunt-agent/.venv/bin/python -c
  "import sys; sys.path.insert(0,'src'); from db import get_supabase_client; c=get_supabase_client();
   r=c.table('openclaw_agent_runs').select('*').order('started_at',desc=True).limit(1).execute();
   print(r.data[0] if r.data else 'No runs found')"`
workdir: /Users/bhargavramkodakandla/Documents/GitHub/job-hunt-agent

---

## /profile — View and toggle eligibility flags

1. Read `config/profile.yaml`
2. Display all 5 flags with current values:
   - work_authorized
   - sponsorship_needed  ← triggers FR-10 (sponsorship filter)
   - itar_eligible        ← skips FR-11 when false
   - clearance_current    ← triggers FR-12 when false
   - clearance_eligible
3. Ask the user which flag to toggle.
4. Confirm the change before writing.
5. Write the updated value back to `config/profile.yaml`.

---

## /config — View and edit pipeline settings

1. Read `config/openclaw.yaml`
2. Show these fields:
   - llm.max_jobs_per_run
   - llm.max_concurrent_evaluations
   - llm.provider
   - llm.model
3. Ask which field to change and what the new value is.
4. Confirm before writing.
5. Write back to `config/openclaw.yaml`.

---

## /titles — Manage job title search list

1. Read `config/agent.yaml`, show `base.titleSearch` as a numbered list.
2. Offer: [A] Add a title / [R] Remove by number
3. Confirm the change.
4. Write back to `config/agent.yaml`.

## /exclude_titles — Manage title exclusion list

Same as /titles but for `base.titleExclusionSearch`.

## /locations — Manage location filter list

Same as /titles but for `base.locationSearch`.

---

## Safety Rules

- Never modify any file outside of `config/` or `outputs/`
- Never print SUPABASE_SERVICE_ROLE_KEY, ANTHROPIC_API_KEY, or any API key in Telegram
- Always confirm with the user before writing any config change
- If the pipeline is already running, refuse a second /run
- Read the file fresh before each edit — never write from stale in-memory state
```

---

## CSV Delivery

The `openclaw message send` CLI command is used for reliable Telegram file attachment delivery. Inline markdown paths are unreliable (render visually but don't deliver a downloadable file object).

```bash
openclaw message send \
  --channel telegram \
  --target <TELEGRAM_CHAT_ID> \
  --message "✅ Run complete — Qualified: N" \
  --media /Users/bhargavramkodakandla/Documents/GitHub/job-hunt-agent/outputs/openclaw_export_YYYYMMDD_HHMMSS.csv
```

`<TELEGRAM_CHAT_ID>` = the same numeric ID in `allowFrom` in `~/.openclaw/openclaw.json`.

---

## Scheduling

Use `HEARTBEAT.md` for recurring runs (timing can drift slightly):
```markdown
Run /job-harvest every 4 hours. Send results CSV to Telegram on completion.
```

Use `openclaw cron` for exact timing:
```bash
openclaw cron add --name job-harvest --every 4h --message "run the job harvest pipeline"
```

---

## What We Build

| Item | Description |
|---|---|
| `skills/job-harvest/SKILL.md` | Skill draft — version controlled in repo |
| `~/.openclaw/workspace/IDENTITY.md` | Agent identity — name, vibe, emoji |
| `~/.openclaw/workspace/USER.md` | User context — name, timezone, notes |

---

## What We Do NOT Build

- No `python-telegram-bot` library
- No `APScheduler`
- No standalone bot process
- No custom auth guard (OpenClaw handles channel auth)

---

## Verified Decisions

| Question | Answer |
|---|---|
| Skill install path | `~/.openclaw/plugin-skills/job-harvest/SKILL.md` (confirmed from `ls ~/.openclaw/plugin-skills/`) |
| Skill draft path | `skills/job-harvest/SKILL.md` in repo root (version controlled, copy to plugin-skills to deploy) |
| Exec tool PATH | Daemon starts with minimal PATH. Always use absolute paths — never rely on PATH. |
| Telegram file delivery | Use `openclaw message send --channel telegram --target <id> --media <path>` — inline markdown unreliable |
| chat_id for DMs | Same numeric ID as `allowFrom` in `~/.openclaw/openclaw.json` |
| CSV naming pattern | `openclaw_export_YYYYMMDD_HHMMSS.csv` in `outputs/` (confirmed from existing files) |
| Python dotenv | Pipeline uses `python-dotenv` with `workdir` = repo root — `.env` loads automatically, no extra OpenClaw config needed |
