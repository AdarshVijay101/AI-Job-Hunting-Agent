# Software Requirements Specification
## Job Harvest Agent
### Automated Job Sourcing, Filtering & Notification System

---

| Field | Value |
|---|---|
| Version | 1.3 (Draft) |
| Status | In Review |
| Date | May 2026 |
| Platform | OpenClaw Agentic Framework |
| Prepared For | AI Foundations & Agentic AI Cohort, Tilian AI |

---

## Table of Contents

1. [Introduction](#1-introduction)
2. [System Overview](#2-system-overview)
3. [Functional Requirements](#3-functional-requirements)
4. [Non-Functional Requirements](#4-non-functional-requirements)
5. [Profile & Agent Config Schema](#5-profile--agent-config-schema)
6. [Helper Scripts Specification](#6-helper-scripts-specification)
7. [Filter Decision Reason Codes](#7-filter-decision-reason-codes)
8. [Database Schema (Supabase)](#8-database-schema-supabase)
9. [V1 Scope & Future Work](#9-v1-scope--future-work)
10. [Open Questions](#10-open-questions)

---

## 1. Introduction

### 1.1 Purpose

This Software Requirements Specification (SRS) defines the requirements for the Job Harvest Agent, an OpenClaw-based agentic system that automates the sourcing, deduplication, filtering, and notification of job postings relevant to the user's profile. The document serves as the authoritative reference for system design, implementation, and lab demonstration within the Tilian AI Agentic AI Cohort.

### 1.2 Scope

The Job Harvest Agent (JHA) is a scheduled system that:

- Polls Apify actors at configurable intervals to fetch fresh job postings
- Deduplicates and preprocesses raw postings before any LLM cost is incurred
- Applies a multi-stage filtering pipeline: deterministic scripts first, then OpenClaw agent reasoning on the reduced set
- Routes postings into an approved list or a discarded list with human-readable reasons
- Notifies the user with a structured summary after each run

The system is profile-driven, meaning all filtering behavior is governed by user-maintained config files with no code changes required.

### 1.3 Problem Statement

> **Real-world context:** Out of 60 job postings reviewed manually, only 3 were actionable. That is a 95% discard rate with significant time cost per posting.

Job seekers applying at scale face a compounding inefficiency: large volumes of raw job postings require manual review before a single application can be sent. The primary discard reasons observed are:

| Discard Reason | Handled By | Notes |
|---|---|---|
| Citizenship / Sponsorship | Script (pre-filter) | Unambiguous phrase matching only |
| ITAR / Export Control | Script (pre-filter) | Consistent standard language across postings |
| Active Security Clearance Required | Script (pre-filter) | Conservative phrase matching; conditionality forwarded to agent |
| Tech Stack Mismatch | OpenClaw Agent | LLM handles nuance better than a script |
| Implicit Disqualifiers | OpenClaw Agent | No keywords present; requires contextual reasoning |
| YOE / Seniority Fit | OpenClaw Agent | Seniority definitions vary by company |
| General Fit Scoring | OpenClaw Agent | Rubric-based multi-dimensional scoring |
| Approved List Prioritization | OpenClaw Agent | Ranks survivors by strength of fit |

### 1.4 Definitions & Acronyms

| Term | Definition |
|---|---|
| JHA | Job Harvest Agent |
| LLM | Large Language Model |
| YOE | Years of Experience |
| ITAR | International Traffic in Arms Regulations |
| TS/SCI | Top Secret / Sensitive Compartmented Information (security clearance level) |
| Apify Actor | A serverless scraping/automation program hosted on the Apify platform |
| ATS | Applicant Tracking System (e.g. Workday, Greenhouse, Lever, Ashby) |
| Approved List | Curated, ranked list of postings that passed all filter stages |
| Discard List | Postings removed from consideration, each with an annotated reason |
| Profile Config | YAML/JSON file(s) describing the user's skills, constraints, and preferences |
| Pre-filter | Zero-LLM-cost script-based pass applied before the OpenClaw agent |

---

## 2. System Overview

### 2.1 High-Level Pipeline

The JHA separates responsibilities clearly: scripts handle everything that does not require reasoning; the OpenClaw agent handles only what scripts cannot.

| Stage | Handled By | Description |
|---|---|---|
| 1. Scheduler Trigger | OpenClaw | Fires every 4 hours (configurable). Initiates a harvest run. |
| 2. Data Fetch | Script | Calls configured Apify actors to pull raw postings. |
| 3. Deduplication | Script | Checks `listing_link` against Supabase. Drops already-seen postings. |
| 4. Preprocessing | Script | Strips HTML, runs location fallback, writes clean row to `jobs` table. |
| 5. Pre-filter | Script | Phrase-based pass for unambiguous discard conditions. Zero LLM cost. |
| 6. Agent Reasoning | OpenClaw | Reads `v_openclaw_pending_jobs`. Implicit disqualifier detection, fit scoring, ranking. |
| 7. Output Routing | OpenClaw | Writes to `job_evaluations`, updates `jobs`. |
| 8. Notification | OpenClaw | Sends structured run summary to configured channel. |

```
[Scheduler: every 4 hours]  <-- OpenClaw
        |
        v
[Apify Actor]  <-- Script: data fetch (Workday and other configured actors)
        |
        v
[Deduplicator]  <-- Script: dedupe on listing_link against Supabase jobs table
        |
        v
[Preprocessing]  <-- Script: html_stripper + location fallback → INSERT into jobs
        |
        v
[Pre-filter: FR-10 to FR-12]  <-- Script: phrase matching, ~60-70% of noise removed here
        |
        +--> DISCARD → prefilter_decision = 'discard', agent_status = 'skipped'
        |
        +--> AMBIGUOUS → prefilter_decision = 'ambiguous', agent_status = 'pending'
        |
        +--> PASS → prefilter_decision = 'pass', agent_status = 'pending'
        |
        v
[OpenClaw Agent reads v_openclaw_pending_jobs]
    - Implicit disqualifier detection
    - Fit scoring via structured rubric
    - Approved list prioritization
        |
        +--> writes to job_evaluations
        +--> updates jobs: latest_ats_score, final_bucket, agent_status = 'evaluated'
        |
        v
[Notifier]  <-- OpenClaw: run summary to configured channel
```

### 2.2 Key Design Principles

- **Scripts before agent:** Deterministic filters eliminate the bulk of noise before any LLM cost is incurred
- **Agent for reasoning only:** OpenClaw is invoked exclusively for tasks requiring contextual judgment, including tech stack and YOE fit
- **Supabase as the shared state:** Both sides of the pipeline communicate exclusively through the database; no direct script-to-agent calls
- **Config-driven behavior:** All filtering logic is controlled by profile config files, not code
- **Transparency:** Every discarded posting includes a human-readable reason for auditability
- **Model-agnostic:** The agent's scoring threshold is configurable and must be calibrated per model

---

## 3. Functional Requirements

### 3.1 Scheduler & Data Fetch

#### FR-01: Configurable Polling Interval
The OpenClaw agent SHALL trigger a harvest run on a configurable interval, defaulting to every 4 hours. The interval SHALL be defined in the agent config file without requiring code changes.

#### FR-02: Apify as Sole V1 Data Source
The data fetch script SHALL pull job postings exclusively from configured Apify actors in V1. The actor ID SHALL be configurable without code changes. Multiple Apify actors MAY be configured for different ATS platforms (e.g. one actor for Workday, one for Greenhouse).

#### FR-03: Run Logging
Each run SHALL produce a structured log entry recording: timestamp, source, raw count fetched, post-dedup count, pre-filter discards by reason, agent discards, and approved count. Run-level counts SHALL also be written to the `openclaw_agent_runs` table.

---

### 3.2 Preprocessing Pipeline (Script Layer)

#### FR-04: HTML Stripping
The `html_stripper` script SHALL strip all HTML tags, attributes, and encoded entities from the raw job description before insert. The cleaned plain text is written to the `jd` column. HTML is never stored.

#### FR-05: Deduplication
The `deduplicator` script SHALL check `listing_link` against the `jobs` table in Supabase before inserting. If the link already exists, the script SHALL increment `seen_count` and update `last_seen_at` via upsert. No duplicate row is created. Deduplication occurs before any preprocessing or LLM cost.

#### FR-06: Location Fallback
`company_name`, `job_title`, and `location` are returned as structured fields by Apify and written directly to the `jobs` table without extraction. If Apify returns `location` as empty or null, the script SHALL run a light regex scan on the cleaned `jd` to attempt extraction. If nothing is found, `location` is stored as null. No other field extraction is performed by scripts; all remaining nuanced extraction (YOE, skills, tech stack) is handled by OpenClaw.

---

### 3.3 Pre-filter (Script Layer, Zero LLM Cost)

> **Design principle:** The pre-filter uses only conservative, high-confidence full-phrase patterns. Single-keyword matching on ambiguous terms (e.g. bare "TS/SCI") is explicitly prohibited. Each rule is eligibility-driven: the user's profile config determines whether a rule runs at all and how strictly it filters. This makes the system usable by any cohort member regardless of their citizenship, authorization, or clearance status.

#### FR-10: Citizenship / Sponsorship Rule

Behavior is determined by `eligibility.sponsorship_needed` and `eligibility.work_authorized` in the profile config:

| Profile State | Rule Behavior |
|---|---|
| `work_authorized: true` AND `sponsorship_needed: false` | Rule is skipped entirely; user needs no sponsorship |
| `sponsorship_needed: true` | Rule runs; postings with denial phrases are discarded with `SPONSORSHIP_NOT_OFFERED` |

Triggering phrases (examples): `"sponsorship not available"`, `"no visa sponsorship"`, `"cannot sponsor"`, `"not able to sponsor"`, `"does not support immigration"`, `"no H1B"`

Must NOT trigger on: `"sponsorship considered"`, `"sponsorship possible"`, `"may be able to sponsor"`

#### FR-11: ITAR / Export Control Rule

Behavior is determined by `eligibility.itar_eligible` in the profile config:

| Profile State | Rule Behavior |
|---|---|
| `itar_eligible: true` | Rule is skipped entirely; user meets ITAR requirements by default |
| `itar_eligible: false` | Rule runs; postings with explicit ITAR language are discarded with `ITAR_RESTRICTION` |

ITAR language is highly standardized and suitable for phrase matching.

#### FR-12: Active Clearance Required Rule

Behavior is determined by `eligibility.clearance_current` and `eligibility.clearance_eligible` in the profile config:

| Profile State | Rule Behavior |
|---|---|
| `clearance_current: true` | Rule is skipped entirely; user already holds an active clearance |
| `clearance_current: false` AND `clearance_eligible: true` | Active-required phrases → discard (`ACTIVE_CLEARANCE_REQUIRED`). Conditional phrases → forward to OpenClaw as `ambiguous` |
| `clearance_current: false` AND `clearance_eligible: false` | All clearance language (active and conditional) → discard (`ACTIVE_CLEARANCE_REQUIRED`) |

Active-required triggering phrases (examples): `"active TS/SCI required"`, `"must currently hold"`, `"existing clearance required"`, `"active clearance required to start"`

Conditional phrases forwarded to OpenClaw when `clearance_eligible: true`: `"ability to obtain TS/SCI"`, `"clearable"`, `"clearance required post-offer"`, `"TS/SCI preferred"`

---

### 3.4 OpenClaw Agent Reasoning

OpenClaw reads exclusively from `v_openclaw_pending_jobs`, which filters to postings where `prefilter_decision IN ('pass', 'ambiguous')` and `agent_status = 'pending'`.

#### FR-14: Implicit Disqualifier Detection
The agent SHALL assess each posting for disqualifying signals that cannot be detected by keyword matching. Examples: defense-adjacent language ("supports classified programs"), implicit citizenship requirements, domain-specific constraints embedded in descriptive text. Postings with identified implicit disqualifiers SHALL be written to `job_evaluations` with `decision = 'DISQUALIFIED'` and a human-readable `disqualification_reasons` entry.

#### FR-15: Configurable Model
The agent's reasoning layer SHALL use a configurable LLM. The model identifier and fit score threshold SHALL be specified in the agent config file. The threshold is model-dependent and must be calibrated by the user.

#### FR-16: Structured Fit Scoring Rubric
The agent SHALL score each posting against the user's profile on the following dimensions, each scored 0-100 with a one-sentence reason:

| Dimension | Column in `job_evaluations` | Description |
|---|---|---|
| Tech Stack Alignment | `tech_stack_score` | Required stack vs. user's skills |
| Seniority Level Fit | `seniority_score` | YOE expectations vs. user's experience |
| Domain / Industry Relevance | `domain_score` | Alignment with user's preferred domains |
| Clearance / Eligibility Fit | `clearance_score` | Active vs. obtainable; user's citizenship and eligibility |
| Overall Role Fit | `overall_fit_score` | Holistic assessment |

The aggregate `ats_score` (0-100) is the weighted result across all dimensions.

#### FR-17: YOE Reasoning
The agent SHALL assess YOE requirements with awareness that seniority titles vary by company. A "Senior Engineer" role requiring 4 YOE and one requiring 8 YOE SHALL be scored differently against the same profile.

#### FR-18: Conditional Clearance Reasoning
The agent SHALL distinguish between postings requiring an active clearance and postings requiring the ability to obtain one. A user who is a citizen and clearance-eligible per their profile SHALL not be penalized for lacking a current clearance when the posting language is conditional.

#### FR-19: Configurable Score Threshold
Postings with an `ats_score` below the configured threshold SHALL have `decision = 'DISQUALIFIED'`. Postings meeting or exceeding the threshold SHALL have `decision = 'QUALIFIED'` or `'AMBIGUOUS'` based on confidence. After writing to `job_evaluations`, the agent SHALL update `jobs.latest_ats_score`, `jobs.final_bucket`, `jobs.latest_evaluated_at`, and `jobs.agent_status = 'evaluated'`.

#### FR-20: Approved List Prioritization
The agent SHALL rank all approved postings by `ats_score` descending. The `v_openclaw_ranked_jobs` view reflects this ordering.

---

### 3.5 Notification

#### FR-21: Run Summary Notification
After each run, the agent SHALL send a structured notification to the configured channel (email, Slack, or webhook). The notification SHALL include: run timestamp, total fetched, deduped out, pre-filter discards by reason, agent discards, approved count, and the top ranked approved postings with scores.

---

## 4. Non-Functional Requirements

### 4.1 Performance
- A single harvest run processing 100 raw postings SHALL complete within 5 minutes under normal API conditions
- Script-layer processing (dedup through pre-filter) SHALL add no more than 5 seconds of total latency per 100 postings
- LLM API calls SHALL be batched where the model provider supports it

### 4.2 Reliability
- The agent SHALL implement retry logic with exponential backoff for all external API calls (Apify, LLM provider)
- A failed run SHALL not corrupt the `jobs` table or leave rows in an inconsistent pipeline state
- Partial runs (e.g. Apify actor fails mid-batch) SHALL still commit processed rows

### 4.3 Configurability
- All behavioral parameters SHALL be modifiable via config files without code changes
- The config schema SHALL be validated at agent startup with clear error messages for invalid values

### 4.4 Observability
- Every filter decision SHALL produce a structured log entry with reason code and job ID
- Token usage per OpenClaw run SHALL be logged to enable cost monitoring
- Run-level counts SHALL be written to `openclaw_agent_runs` for historical reporting

---

## 5. Profile & Agent Config Schema

### 5.1 User Profile Config

```yaml
# profile.yaml

# Eligibility block — controls which pre-filter rules run and how strictly
eligibility:
  work_authorized: true       # true = already authorized to work; FR-10 skipped if sponsorship_needed is also false
  sponsorship_needed: false   # true = user requires visa sponsorship; FR-10 runs and filters denial phrases
  itar_eligible: true         # true = user meets ITAR requirements; FR-11 skipped entirely
  clearance_current: false    # true = user holds an active clearance; FR-12 skipped entirely
  clearance_eligible: true    # true = user is a citizen and can obtain clearance;
                              #        FR-12 discards active-required only; forwards conditional to OpenClaw
                              # false = FR-12 discards all clearance language including conditional

years_of_experience: 6

skills:
  - Python
  - TypeScript
  - React
  - AWS
  - PostgreSQL

target_roles:
  - Software Engineer
  - Backend Engineer
  - Full Stack Engineer

target_salary_min: 130000

preferred_locations:
  - Remote
  - Austin, TX
  - New York, NY
```

### 5.2 Agent Config

```yaml
# agent.yaml

poll_interval_hours: 4

sources:
  - type: apify
    actor_id: "your_workday_actor_id"
    credentials_env: APIFY_TOKEN

llm_model: "gpt-4o"
llm_fit_threshold: 70           # 0-100 scale; model-dependent, calibrate before use

pre_filter_phrases_path: "config/phrase_lists.yaml"

notification_channel: "slack"
notification_endpoint: "https://hooks.slack.com/services/YOUR/WEBHOOK/URL"
```

### 5.3 Pre-filter Phrase Lists Config

```yaml
# config/phrase_lists.yaml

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

clearance_conditional:          # forwarded to OpenClaw as ambiguous; never discarded by script
  - "ability to obtain"
  - "clearable"
  - "post-offer"
  - "preferred"
```

---

## 6. Helper Scripts Specification

### 6.1 `html_stripper`
Strips all HTML tags, attributes, and encoded entities from raw job description text. Runs before insert; HTML is never written to the database.

- **Input:** raw HTML string from Apify response
- **Output:** plain text string written to `jobs.jd`
- **Error handling:** must handle malformed HTML without throwing

### 6.2 `deduplicator`
Checks `listing_link` against the `jobs` table in Supabase. New postings are inserted; existing ones are upserted to increment `seen_count` and update `last_seen_at`.

- **Input:** list of job objects from Apify
- **Output:** list of new postings only (for preprocessing); upsert applied to known ones
- **Constraint:** must execute before preprocessing and before any LLM cost

### 6.3 `location_fallback`
If Apify returns `location` as empty or null, runs a light regex scan on the cleaned `jd` to attempt extraction. Writes result to `jobs.location`; stores null if nothing found.

- **Input:** Apify location value, cleaned `jd` string
- **Output:** location string or null
- **Scope:** location only; no other field extraction is performed by scripts

### 6.4 `pre_filter`
Applies FR-10 through FR-12 in sequence using phrase lists loaded from `phrase_lists.yaml`. Sets `prefilter_decision` and `prefilter_reasons` on the job row.

```json
{
  "decision": "discard",
  "reason_code": "ACTIVE_CLEARANCE_REQUIRED",
  "reason_text": "Posting requires active TS/SCI clearance on day one ('must currently hold TS/SCI'). User does not hold an active clearance."
}
```

> **Hard constraint:** Phrase lists must use full phrases, not single keywords. Bare "TS/SCI" alone is never a trigger.

---

## 7. Filter Decision Reason Codes

| Reason Code | Stage | Description |
|---|---|---|
| `DUPLICATE_POSTING` | Script: Dedup | `listing_link` already exists in `jobs` table |
| `SPONSORSHIP_NOT_OFFERED` | Script: Pre-filter | Explicit unambiguous language denying visa sponsorship |
| `ITAR_RESTRICTION` | Script: Pre-filter | ITAR or export control requirements not met by profile |
| `ACTIVE_CLEARANCE_REQUIRED` | Script: Pre-filter | Active, current clearance required on day one |
| `IMPLICIT_DISQUALIFIER` | OpenClaw Agent | Contextual disqualifier detected without explicit keywords |
| `LOW_FIT_SCORE` | OpenClaw Agent | Aggregate ATS score below configured threshold |

---

## 8. Database Schema (Supabase)

### 8.1 Technology Decision
Persistent storage uses **Supabase (PostgreSQL)**. The database is the sole communication layer between the script pipeline and the OpenClaw agent; there are no direct script-to-agent calls.

### 8.2 Schema File Split

The schema is split into two files reflecting team ownership:

| File | Owner | Contains |
|---|---|---|
| `schema_your_side.sql` | Team Member 1 | `jobs`, `resume_versions`, `v_openclaw_pending_jobs` |
| `schema_his_side.sql` | Team Member 2 | `openclaw_agent_runs`, `job_evaluations`, `v_openclaw_ranked_jobs` |

Team Member 1 runs their file first to set up the Supabase project, then shares access. Team Member 2 runs their file on top. Each team member owns their tables and does not modify the other's.

### 8.3 Table Summary

| Table | Owner | Purpose |
|---|---|---|
| `jobs` | Team Member 1 (scripts write) | Core posting lifecycle from fetch to final bucket |
| `resume_versions` | Team Member 1 (manual) | Active resume/profile text read by OpenClaw for JD matching |
| `openclaw_agent_runs` | Team Member 2 (OpenClaw writes) | One row per evaluation batch; run-level observability |
| `job_evaluations` | Team Member 2 (OpenClaw writes) | Per-job rubric scores, skill matches, reasoning output |

### 8.4 `jobs` Table Columns

| Column | Type | Notes |
|---|---|---|
| `id` | uuid PK | Auto-generated |
| `job_id` | text | ATS platform's own job ID from Apify |
| `source` | text | ATS system: `'workday'`, `'greenhouse'`, `'lever'`, `'ashby'` |
| `company_name` | text NOT NULL | Structured field from Apify |
| `job_title` | text NOT NULL | Structured field from Apify |
| `listing_link` | text UNIQUE | Original URL from Apify; deduplification key |
| `location` | text | Apify value; fallback regex on `jd`; null if not found |
| `posted_at` | text | Kept as text; source date strings are inconsistent |
| `jd` | text | HTML-stripped plain text; cleaned before insert |
| `prefilter_decision` | enum | `not_run` / `pass` / `ambiguous` / `discard` / `error` |
| `prefilter_reasons` | jsonb | Array of `{reason_code, reason_text}` |
| `disqualifier_flags` | jsonb | Ambiguous signals forwarded to OpenClaw |
| `agent_status` | enum | `not_ready` / `pending` / `in_progress` / `evaluated` / `skipped` / `error` |
| `final_bucket` | enum | `QUALIFIED` / `AMBIGUOUS` / `DISQUALIFIED` |
| `latest_ats_score` | numeric(5,2) | Denormalized from latest `job_evaluations` row |
| `latest_evaluated_at` | timestamptz | Denormalized from latest `job_evaluations` row |
| `is_bookmarked` | boolean | User flag |
| `notes` | text | Free-text user notes |
| `date_added` | timestamptz | When first fetched |
| `last_seen_at` | timestamptz | Updated on each Apify upsert |
| `seen_count` | integer | Incremented on each Apify upsert |

### 8.5 Pipeline Handoff Contract

**Scripts write to `jobs` and set:**

| Scenario | `prefilter_decision` | `agent_status` | `final_bucket` |
|---|---|---|---|
| Passed all pre-filters | `pass` | `pending` | *(null)* |
| Conditional language detected | `ambiguous` | `pending` | *(null)* |
| Hard discard by script | `discard` | `skipped` | `DISQUALIFIED` |
| Preprocessing error | `error` | `error` | *(null)* |

**OpenClaw reads from:** `v_openclaw_pending_jobs`

**OpenClaw writes to:** `job_evaluations` (set previous `is_latest = false` on same `job_id` before inserting)

**OpenClaw updates on `jobs`:** `latest_ats_score`, `final_bucket`, `latest_evaluated_at`, `agent_status = 'evaluated'`

### 8.6 Views

| View | Purpose |
|---|---|
| `v_openclaw_pending_jobs` | What OpenClaw reads; filtered to `prefilter_decision IN ('pass', 'ambiguous')` and `agent_status = 'pending'` |
| `v_openclaw_ranked_jobs` | Post-evaluation; joins latest evaluation to each job, ordered by decision then `ats_score` descending |

---

## 9. V1 Scope & Future Work

### 9.1 In Scope for V1

- Apify as sole data source (configurable actor IDs per ATS platform)
- Preprocessing pipeline: `html_stripper`, `deduplicator`, `location_fallback`
- Script-based pre-filter covering FR-10 to FR-12 with user-editable phrase lists
- Supabase as persistent storage and the shared state between pipeline and agent
- OpenClaw agent for implicit disqualifier detection, fit scoring, and prioritization
- Run summary notification via one configured channel
- OpenClaw-managed 4-hour polling schedule

### 9.2 Out of Scope for V1

- Hiring Cafe API integration
- Automated job application submission
- Cover letter or resume tailoring
- UI dashboard for browsing lists
- Multi-user support
- LinkedIn, Indeed, or other non-Apify source scraping

### 9.3 Potential V2 Features

- **Auto-apply:** Browser automation for Greenhouse, Ashby, and Lever postings requiring no login
- **Resume tailoring agent:** Generates a targeted resume version per approved posting
- **Application tracker:** Logs status, follow-up dates, and outcomes per application
- **Feedback loop:** User marks false positives/negatives to refine agent prompts over time
- **Hiring Cafe integration:** Add as a secondary source alongside Apify
- **Multi-source expansion:** Additional Apify actors for more ATS platforms

---

## 10. Open Questions

| # | Question | Notes |
|---|---|---|
| 1 | Which LLM is the primary target for the OpenClaw reasoning layer? | `ats_score` threshold is 0-100 scale; must be calibrated per model before use |
| 2 | What notification channel is available on the VPS? | Email (SMTP) requires least setup; Slack/webhook need credentials |
| 3 | Should `clearance_conditional` phrases be user-editable in the phrase list config? | Recommended yes; novel conditional phrasing appears in the wild |
| 4 | What is the maximum acceptable token budget per OpenClaw run? | Needed to set batch size limits |

---

*Job Harvest Agent SRS v1.2 (Draft) | Tilian AI Agentic AI Cohort*
