# PLAN.md — Phase 1: Script Pipeline (Your Side)

This document covers the implementation plan for Team Member 1's portion of the Job Harvest Agent: Supabase setup through pre-filter. OpenClaw agent work (Team 2) is out of scope here.

**Reference:** `Job_Harvest_Agent_SRS_v1.3.md`, `CLAUDE.md`  
**Migrations:** `sql_migrations/schema_preprocessing.sql`

---

## Phase Overview

```
[Phase 1] DB Setup → [Phase 2] Apify Fetch → [Phase 3] Dedup → [Phase 4] Preprocessing → [Phase 5] Pre-filter
```

Each phase is independently testable before moving to the next. Rollback = revert one file.

---

## Phase 1 — Supabase DB Setup

**Goal:** Get `jobs`, `resume_versions`, and `v_openclaw_pending_jobs` live in Supabase.

**Steps:**
1. Create a new Supabase project
2. Run `sql_migrations/schema_preprocessing.sql` in the Supabase SQL editor
3. Verify enums created: `prefilter_decision_type`, `agent_status_type`, `final_bucket_type`
4. Verify tables exist: `jobs`, `resume_versions`
5. Verify view exists: `v_openclaw_pending_jobs`
6. Copy `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` into a local `.env` file (gitignored)

**Done when:** You can `SELECT * FROM jobs` and `SELECT * FROM v_openclaw_pending_jobs` without errors.

---

## Phase 2 — Apify Fetch

**Goal:** Hit an Apify actor API and return a list of raw job objects.

**File to create:** `src/fetch/apify_client.py`

**What it does:**
- Reads `APIFY_TOKEN` from env and `actor_id` from `agent.yaml`
- Calls the Apify actor run endpoint (synchronous run or polling for async)
- Returns a list of job objects, each with at minimum: `company_name`, `job_title`, `location`, `listing_link`, raw HTML `jd`
- Logs fetch count on success; raises on API error

**Config needed (`agent.yaml`):**
```yaml
sources:
  - type: apify
    actor_id: "your_actor_id_here"
    credentials_env: APIFY_TOKEN
```

**Test:** Run the fetch script standalone, print the first 3 results, confirm all required fields are present.

**Done when:** Script prints N job objects from Apify with no errors and `listing_link` is populated on each.

---

## Phase 3 — Deduplication

**Goal:** Before any processing, drop postings already in the DB; upsert metadata on known ones.

**File to create:** `src/pipeline/deduplicator.py`

**What it does:**
- Takes the list of raw job objects from Phase 2
- Queries `jobs` table for existing `listing_link` values (bulk query, not one-by-one)
- For **known** listings: `UPDATE jobs SET seen_count = seen_count + 1, last_seen_at = now() WHERE listing_link = $1`
- For **new** listings: passes them forward to preprocessing
- Returns two lists: `new_jobs`, `duplicate_jobs`
- Logs: "X new, Y duplicates" per run

**Constraint from SRS:** Dedup must run before HTML stripping and before any LLM cost.

**Test:** Insert a dummy row into `jobs` manually with a known `listing_link`. Run dedup with a batch that includes that link. Confirm the dummy row's `seen_count` increments and it does not appear in the `new_jobs` output.

**Done when:** Duplicates are filtered out, `seen_count` increments correctly, new jobs pass through.

---

## Phase 4 — Preprocessing

**Goal:** Clean each new job and insert a well-formed row into `jobs`.

**Files to create:**
- `src/pipeline/html_stripper.py`
- `src/pipeline/location_fallback.py`
- `src/pipeline/inserter.py`

### 4a — HTML Stripper (`html_stripper.py`)

- Input: raw HTML string from Apify's `jd` field
- Output: plain text string
- Use `BeautifulSoup` (or `html.parser`) to strip all tags, attributes, and HTML entities
- Must handle malformed HTML without throwing
- Result written to `jobs.jd`; HTML is never stored in the DB

### 4b — Location Fallback (`location_fallback.py`)

- Input: Apify's `location` value (may be empty/null) + cleaned `jd` string
- If Apify's `location` is non-empty: use it directly, no regex needed
- If empty/null: run a light regex scan on `jd` to extract a location string
  - Target patterns: city/state combos, "Remote", "Hybrid – [city]", US state abbreviations
  - Return null if nothing found; do not guess
- Scope is **location only** — no other field extraction (YOE, skills, etc.) is done by scripts

### 4c — Inserter (`inserter.py`)

Writes the cleaned job to `jobs` with these defaults:

| Column | Value on insert |
|---|---|
| `prefilter_decision` | `'not_run'` |
| `agent_status` | `'not_ready'` |
| `final_bucket` | `NULL` |
| `jd` | cleaned plain text from html_stripper |
| `location` | result from location_fallback |
| `date_added` | `now()` |
| `last_seen_at` | `now()` |
| `seen_count` | `1` |

**Test:** Run phases 2 → 3 → 4 on a small batch (5–10 jobs). Query `SELECT id, company_name, job_title, location, prefilter_decision, agent_status FROM jobs` and confirm rows appear with no HTML in `jd`, correct defaults.

**Done when:** New jobs appear in `jobs` table with `prefilter_decision = 'not_run'` and `jd` is plain text.

---

## Phase 5 — Pre-filter (FR-10 to FR-12)

**Goal:** Apply three eligibility-driven phrase-matching rules to each job with `prefilter_decision = 'not_run'`. Zero LLM cost.

**Files to create:**
- `src/pipeline/pre_filter.py`
- `config/phrase_lists.yaml`
- `config/profile.yaml`

### Phrase list format (`config/phrase_lists.yaml`)

```yaml
sponsorship_deny:
  - "sponsorship not available"
  - "cannot sponsor"
  - "not able to sponsor"
  - "no visa sponsorship"
  - "does not support immigration"
  - "no H1B"

active_clearance_required:
  - "active TS/SCI required"
  - "must currently hold"
  - "existing clearance required"
  - "active clearance required to start"

clearance_conditional:
  - "ability to obtain"
  - "clearable"
  - "clearance required post-offer"
  - "TS/SCI preferred"
```

**Hard constraint:** All phrase list entries are **full phrases**. Single keywords (e.g. bare `"TS/SCI"`) are never valid trigger entries.

### Rule logic

**FR-10 — Sponsorship** (runs only if `profile.eligibility.sponsorship_needed = true`)
- Case-insensitive phrase scan of `jd` against `sponsorship_deny` list
- Match → `prefilter_decision = 'discard'`, reason code `SPONSORSHIP_NOT_OFFERED`
- Must NOT trigger on: `"sponsorship considered"`, `"may be able to sponsor"`

**FR-11 — ITAR** (runs only if `profile.eligibility.itar_eligible = false`)
- Scan `jd` for ITAR/export control phrases
- Match → `prefilter_decision = 'discard'`, reason code `ITAR_RESTRICTION`

**FR-12 — Active Clearance** (behavior depends on two flags)

| Profile flags | Behavior |
|---|---|
| `clearance_current: true` | Skip rule entirely |
| `clearance_current: false`, `clearance_eligible: true` | `active_clearance_required` match → discard (`ACTIVE_CLEARANCE_REQUIRED`); `clearance_conditional` match → `ambiguous` + set `disqualifier_flags` |
| `clearance_current: false`, `clearance_eligible: false` | Both lists → discard (`ACTIVE_CLEARANCE_REQUIRED`) |

### Output format

Each rule writes to `prefilter_reasons` (JSONB array):
```json
{
  "reason_code": "ACTIVE_CLEARANCE_REQUIRED",
  "reason_text": "Posting requires active TS/SCI clearance on day one ('must currently hold TS/SCI'). User does not hold an active clearance."
}
```

### State transitions after pre-filter

| Result | `prefilter_decision` | `agent_status` | `final_bucket` |
|---|---|---|---|
| No rule triggered | `pass` | `pending` | NULL |
| Conditional clearance language | `ambiguous` | `pending` | NULL |
| Any hard discard rule | `discard` | `skipped` | `DISQUALIFIED` |

**Test cases to verify:**
1. A job with `"no visa sponsorship"` in JD → `SPONSORSHIP_NOT_OFFERED` discard (when `sponsorship_needed: true`)
2. A job with `"must currently hold TS/SCI"` → `ACTIVE_CLEARANCE_REQUIRED` discard (when `clearance_current: false`)
3. A job with `"ability to obtain TS/SCI"` → `ambiguous`, `pending` (when `clearance_eligible: true`)
4. A clean job → `pass`, `pending`
5. A job with `"sponsorship considered"` → no discard (false-positive check)

**Done when:** `SELECT prefilter_decision, agent_status, final_bucket, prefilter_reasons FROM jobs` shows correct values for each test case. `v_openclaw_pending_jobs` returns only `pass` and `ambiguous` rows.

---

## End State After Phase 5

OpenClaw (Team 2) can begin their work. The `v_openclaw_pending_jobs` view is populated with scored, pre-filtered rows ready for agent evaluation.

---

## Development Workflow — Skills to Use

These Claude Code skills (`/skill-name`) map directly to stages in this plan.

### `/tdd` — **default for every phase**

**TDD is the rule of thumb.** Before writing any `.py` file, write the tests first. Red → green → refactor.

Each phase has defined test cases — use `/tdd` to drive implementation. Particularly critical for:
- Phase 3 (deduplicator): upsert logic has edge cases (race conditions, bulk queries)
- Phase 5 (pre-filter): phrase matching with false-positive constraints is test-first territory

Invoke before writing any new `.py` file: `/tdd implement the deduplicator per PLAN.md Phase 3`

### `/to-issues` — use after reviewing PLAN.md

Convert the 5 phases into independently-grabbable GitHub issues so progress is trackable. Each phase becomes one issue with sub-tasks.

Invoke once: `/to-issues` — it will read PLAN.md and create issues from the phase structure.

### `/simplify` — use after completing each phase

After each phase is working and tested, run `/simplify` to catch dead code, redundant abstractions, or anything that can be consolidated before moving to the next phase.

Invoke after each phase's "done when" condition is met.

### `/diagnose` — use when a phase is stuck

If Apify fetch returns unexpected shapes, dedup is missing rows, or pre-filter is producing wrong decisions, use `/diagnose` to run a structured reproduce → hypothesize → instrument loop instead of ad-hoc debugging.

Invoke when: a phase's test cases are failing and the root cause isn't obvious.

### `/security-review` — use before handing off to Team 2

Before `v_openclaw_pending_jobs` is shared with the OpenClaw team, run `/security-review` to verify that credentials (Supabase keys, Apify token) are handled correctly via env vars and that no secrets are committed.

Invoke once: after Phase 5 is complete, before sharing DB access.

## File Layout (after all phases)

```
job-hunt-agent/
├── src/
│   ├── db.py
│   ├── fetch/
│   │   └── apify_client.py
│   └── pipeline/
│       ├── deduplicator.py
│       ├── html_stripper.py
│       ├── location_fallback.py
│       ├── inserter.py
│       └── pre_filter.py
├── config/
│   ├── profile.yaml
│   ├── agent.yaml
│   └── phrase_lists.yaml
├── tests/
│   ├── conftest.py
│   ├── unit/
│   │   ├── test_html_stripper.py
│   │   ├── test_location_fallback.py
│   │   └── test_pre_filter.py
│   └── integration/
│       ├── conftest.py
│       ├── test_db_connection.py
│       ├── test_apify_fetch.py
│       ├── test_deduplicator.py
│       └── test_inserter.py
├── scripts/
│   └── run_pipeline.py
├── sql_migrations/
│   ├── schema_preprocessing.sql
│   ├── schema_dedup_helpers.sql
│   └── schema_openclaw_processing.sql
├── pytest.ini
├── .env                  (gitignored)
├── requirements.txt
├── CLAUDE.md
├── PLAN.md
└── Job_Harvest_Agent_SRS_v1.3.md
```

## Environment Variables

```
SUPABASE_URL=
SUPABASE_SERVICE_ROLE_KEY=
APIFY_TOKEN=
```

## Language & Setup

All implementation is **Python 3**. Before running any script:

```bash
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
```

## `requirements.txt`

```
supabase
httpx
beautifulsoup4
pyyaml
python-dotenv
pytest>=7.0
```
