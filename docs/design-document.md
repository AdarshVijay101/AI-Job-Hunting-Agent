# Job Harvest Agent — System Design Document

**Audience:** Business Users, Solution Architects, Product Stakeholders
**Version:** 1.0 · June 2026

---

## 1. What Is This System?

**Job Harvest Agent (JHA)** is an automated job-search assistant. It continuously monitors job boards, collects new postings, screens them against a candidate's profile and resume, and surfaces only the most relevant opportunities through a web dashboard — ranked by compatibility score with evidence explaining why.

The system replaces the manual work of browsing dozens of job boards, reading descriptions, and deciding which ones are worth applying to. Instead of the candidate spending hours doing first-pass screening, the system handles that automatically — and shows its reasoning so the candidate can trust (or override) the result.

### What It Does in Plain Language

```
Every few hours (or on demand):

  1. Collects new job postings from job boards via Apify
  2. Removes duplicate postings it has seen before
  3. Filters out obvious mismatches without using AI (e.g. requires active security clearance you don't have)
  4. Sends remaining jobs to an AI model to extract structured evidence
  5. A Python rules engine — not the AI — calculates a compatibility score
  6. Jobs are bucketed: QUALIFIED / AMBIGUOUS / DISQUALIFIED
  7. Results appear in a web dashboard, with full evidence for every score
```

### What It Does NOT Do

- It does not apply to jobs automatically.
- It does not write cover letters or resumes.
- It does not make final hiring decisions — only the candidate does.
- The AI model never decides a score — it only reads text and extracts structured evidence.

---

## 2. System Components

The system is made up of six major components:

```
┌─────────────────────────────────────────────────────────────────────┐
│                        JOB HARVEST AGENT                            │
│                                                                     │
│  ┌──────────────┐   ┌──────────────┐   ┌──────────────────────┐   │
│  │   Job Board   │   │   Pipeline   │   │   ATS Scoring Engine │   │
│  │   Connector   │──▶│  (Team 1)    │──▶│      (Team 2)        │   │
│  │  (Apify)      │   │              │   │                       │   │
│  └──────────────┘   └──────────────┘   └──────────────────────┘   │
│                                                  │                  │
│                            ┌─────────────────────▼──────────────┐  │
│                            │         Database (Supabase)         │  │
│                            └──────────────────┬─────────────────┘  │
│                                               │                    │
│  ┌─────────────────────┐   ┌──────────────────▼─────────────────┐  │
│  │  Operations         │   │      Dashboard (Next.js)            │  │
│  │  Interface          │   │                                     │  │
│  │  (OpenClaw+Telegram)│   └────────────────────────────────────┘  │
│  │  ~run · ~schedule   │                                           │
│  │  ~config · ~auth-status│                                           │
│  └─────────────────────┘                                           │
└─────────────────────────────────────────────────────────────────────┘
```

| # | Component | Technology | Who Owns It |
|---|---|---|---|
| 1 | Job Board Connector | Apify (cloud scraping service) | External service |
| 2 | Collection Pipeline | Python scripts | Team 1 |
| 3 | ATS Scoring Engine | Python + LLM (AI model) | Team 2 |
| 4 | Database | Supabase (PostgreSQL) | Shared |
| 5 | Dashboard | Next.js web app | Team 2 |
| 6 | Operations Interface | OpenClaw + Telegram | Team 2 |

---

## 3. What Each Component Does

### 3.1 Job Board Connector (Apify)

Apify is a cloud platform that runs automated web scrapers called "actors". The system uses pre-built Apify actors to collect job listings from platforms like Workday, Greenhouse, Lever, and LinkedIn. No custom scraper code is maintained by this team.

**Inputs:** Job board URLs, job title search terms (e.g. "Software Engineer", "Backend Engineer")
**Output:** A list of raw job postings (title, company, location, job description HTML, link)
**Trigger:** Called by the pipeline on each cycle

---

### 3.2 Collection Pipeline (Team 1)

This is the data-preparation stage. It takes raw job postings from Apify and converts them into clean, structured records stored in the database.

**Four steps run in sequence:**

```
Raw Apify Jobs
      │
      ▼
┌─────────────────────────────────────────────────────────────────┐
│  Step 1: Deduplication                                          │
│  Checks if we have already seen this job posting before         │
│  (using the job's URL as a unique key). Duplicate URLs are      │
│  tracked but not re-evaluated.                                  │
└─────────────────────────────────────────────────────────────────┘
      │ (new jobs only)
      ▼
┌─────────────────────────────────────────────────────────────────┐
│  Step 2: Pre-processing                                         │
│  Strips HTML from job descriptions → clean plain text.          │
│  Resolves missing location fields using Apify location data     │
│  or regex patterns in the description.                          │
└─────────────────────────────────────────────────────────────────┘
      │
      ▼
┌─────────────────────────────────────────────────────────────────┐
│  Step 3: Database Insert                                        │
│  Saves clean job records to the `jobs` table in Supabase.       │
│  Status set to "pending" — ready for ATS evaluation.            │
└─────────────────────────────────────────────────────────────────┘
      │
      ▼
┌─────────────────────────────────────────────────────────────────┐
│  Step 4: Pre-filter (Rule-Based, Zero AI Cost)                  │
│  Applies phrase-matching rules to immediately discard jobs that  │
│  are obvious non-starters based on the candidate's profile:     │
│                                                                  │
│  • Requires visa sponsorship (if candidate doesn't need it)      │
│  • Requires ITAR eligibility (if candidate is not eligible)      │
│  • Requires active security clearance the candidate doesn't hold │
│                                                                  │
│  Discarded jobs are marked DISQUALIFIED and skip the AI stage.   │
└─────────────────────────────────────────────────────────────────┘
      │ (surviving jobs only)
      ▼
  Supabase: status = "pending", ready for ATS evaluation
```

**Why this matters to the business:** Pre-filtering removes obvious mismatches without spending any AI credits. Only jobs that pass these basic checks move to the more expensive AI evaluation stage.

---

### 3.3 ATS Scoring Engine (Team 2)

This is the intelligence layer. "ATS" stands for Applicant Tracking System — this engine mimics the logic a human recruiter or an employer's ATS would use, but from the candidate's perspective.

**The key design principle: The AI is a reader, not a decider.**

```
┌──────────────────────────────────────────────────────────────────┐
│                      ATS SCORING ENGINE                          │
│                                                                  │
│  ┌──────────────────────────────────────────────────────────┐   │
│  │  AI MODEL (e.g. Claude, GPT-4, Gemma)                    │   │
│  │                                                           │   │
│  │  Reads: Job Description + Candidate's Resume             │   │
│  │  Outputs: Structured JSON list of every requirement,     │   │
│  │           whether it was matched, and exact text quotes  │   │
│  │           from both the JD and the resume as evidence.   │   │
│  │                                                           │   │
│  │  Does NOT: Assign a score. Does NOT decide QUALIFIED.    │   │
│  └──────────────────────────────────────────────────────────┘   │
│                          │                                       │
│                          ▼                                       │
│  ┌──────────────────────────────────────────────────────────┐   │
│  │  PYDANTIC VALIDATOR (Schema Guard)                        │   │
│  │                                                           │   │
│  │  Validates the AI's JSON response against a strict        │   │
│  │  schema. If the AI returns anything malformed, the        │   │
│  │  evaluation is safely logged as "failed" — no corrupt     │   │
│  │  data reaches the database.                               │   │
│  └──────────────────────────────────────────────────────────┘   │
│                          │ (valid JSON only)                     │
│                          ▼                                       │
│  ┌──────────────────────────────────────────────────────────┐   │
│  │  PYTHON SCORING ENGINE (Deterministic Rules)              │   │
│  │                                                           │   │
│  │  Computes the final ATS score using fixed weights:        │   │
│  │    Tech Stack match .............. 45%                    │   │
│  │    Seniority / Experience match .. 30%                    │   │
│  │    Domain / Industry match ........ 15%                   │   │
│  │    Security Clearance match ........ 10%                  │   │
│  │                                                           │   │
│  │  Assigns a final decision bucket:                         │   │
│  │    ✅ QUALIFIED      — Score ≥ 70, no hard gate failed   │   │
│  │    ⚠️  AMBIGUOUS     — Score 40–69, some gaps exist      │   │
│  │    ❌ DISQUALIFIED   — Score < 40, or hard gate failed    │   │
│  └──────────────────────────────────────────────────────────┘   │
│                          │                                       │
│                          ▼                                       │
│  ┌──────────────────────────────────────────────────────────┐   │
│  │  PROOF LAYER WRITER                                       │   │
│  │                                                           │   │
│  │  Saves one row per requirement to the database            │   │
│  │  (e.g. "Requires Python — MATCHED, score 4.5/5.0,        │   │
│  │   JD quote: '...', resume quote: '...'")                  │   │
│  │                                                           │   │
│  │  Powers the "show me why" drawer in the dashboard.        │   │
│  └──────────────────────────────────────────────────────────┘   │
└──────────────────────────────────────────────────────────────────┘
```

**Why this matters to the business:** Because Python — not the AI — computes all scores, the results are reproducible and auditable. If scoring thresholds change, existing evaluations can be re-scored instantly without calling the AI again.

---

### 3.4 Database (Supabase)

Supabase is a managed PostgreSQL database hosted in the cloud. It acts as the central state machine and the single source of truth for the entire system.

**Key tables:**

| Table | What It Stores |
|---|---|
| `jobs` | Every job posting seen — current status, final decision, score |
| `job_evaluations` | Detailed per-evaluation record — scores per dimension, AI reasoning |
| `ats_requirement_matches` | Every requirement for every job — matched/unmatched, with quotes |
| `resume_versions` | The candidate's resume text used for evaluation |
| `openclaw_agent_runs` | Log of every pipeline run — counts, timing, errors |

**Views (what the dashboard reads):**

Rather than the dashboard querying raw tables, three pre-joined "views" serve as a clean contract:

| View | Used By |
|---|---|
| `v_openclaw_ranked_jobs` | Approved Jobs page, All Jobs page |
| `v_ats_evaluation_summary` | ATS Summary page |
| `v_ats_match_proof` | Per-requirement Proof Drawer |

The dashboard reads from these views and may write two fields on the `jobs` table (`is_bookmarked`, `notes`). The Cleanup page additionally deletes stale job records from the `jobs` table based on configurable retention rules — it never touches QUALIFIED or AMBIGUOUS jobs. The dashboard never recomputes scores.

---

### 3.5 Dashboard (Next.js)

A web interface for the candidate to review results. It is primarily read-only — scores are never recomputed — but supports three write operations: bookmarking jobs, adding notes, and deleting stale records via the Cleanup page. It is served from a Docker container and connects to the Supabase views over HTTPS.

**Pages:**

```
┌─────────────────────────────────────────────────────────────────────┐
│  SIDEBAR                  │  MAIN CONTENT                          │
│                           │                                         │
│  📋 Approved Jobs         │  Shows QUALIFIED + AMBIGUOUS jobs       │
│                           │  Filterable by score, company, date     │
│                           │  Click any row → slide panel with full  │
│                           │  score breakdown + "View Proof" button  │
│  ─────────────────────    │                                         │
│  🗂️  All Jobs             │  Every job ever ingested                │
│                           │  Includes DISQUALIFIED, with reasons    │
│  ─────────────────────    │                                         │
│  📊 ATS Summary           │  High-level eval stats per job          │
│                           │  Shows proof row counts, hard gates     │
│                           │  Click row → Proof Drawer               │
│  ─────────────────────    │                                         │
│  📄 Resumes               │  Resume versions used for evaluations   │
│  ─────────────────────    │                                         │
│  📈 Analytics             │  Charts: score distributions, trends    │
│  ─────────────────────    │                                         │
│  🕐 Run History           │  Log of every pipeline execution        │
│                           │  Counts, duration, error messages       │
│  ─────────────────────    │                                         │
│  🧹 Cleanup               │  Delete stale job records by rule type  │
│                           │  Configurable retention per rule        │
│                           │  (pending, disqualified, skipped, error)│
│                           │  Live preview count before deletion     │
└─────────────────────────────────────────────────────────────────────┘
```

The dashboard supports a **light/dark mode toggle** (sidebar control, persisted to `localStorage`, defaults to dark).

**The Proof Drawer** is a key UX feature. Clicking "View Proof" on any evaluated job opens a side panel showing every individual requirement from the job description, whether the candidate matched it, the strength of the match, and direct quotes from both the job description and the resume as evidence.

---

### 3.6 OpenClaw — Pipeline Operations Interface

OpenClaw is a locally-running AI agent that connects to Telegram. It acts as the **human-in-the-loop interface** for the Job Harvest pipeline — the layer between the candidate and the backend that handles scheduling, commands, and notifications. Think of it as a personal operations assistant that lives in your Telegram chat.

**Why OpenClaw instead of a custom bot?**

Building a Telegram bot from scratch requires writing auth, scheduling, error handling, file delivery, and a command router. OpenClaw provides all of that out of the box. The team built one configuration file — the "skill" — that teaches OpenClaw how to operate the JHA pipeline. OpenClaw handles everything else.

**What OpenClaw does for JHA:**

```
┌────────────────────────────────────────────────────────────────────┐
│  CANDIDATE types a command in Telegram                             │
│                                                                    │
│     ~run          → triggers a full pipeline cycle                 │
│     ~schedule     → add / view / cancel cron-based schedules       │
│     ~auth-status  → view or toggle eligibility flags               │
│     ~config       → view or change LLM settings                    │
│     ~apify-titles → manage job title search list                   │
│                                                                    │
│                          ▼                                         │
│  OpenClaw receives the command via Telegram                        │
│                          ▼                                         │
│  OpenClaw reads the JHA skill file and follows the instructions    │
│                          ▼                                         │
│  OpenClaw runs the pipeline script as a shell command              │
│                          ▼                                         │
│  OpenClaw sends back a summary + attaches the results CSV          │
│  directly in the same Telegram conversation                        │
└────────────────────────────────────────────────────────────────────┘
```

**What a typical interaction looks like:**

1. Candidate types `~run` in Telegram
2. OpenClaw replies: *"🚀 Pipeline started. This takes 2–5 minutes..."*
3. The pipeline runs — fetches jobs, evaluates them, writes results to the database
4. OpenClaw replies with a summary: *"✅ Run complete — Fetched: 847 | New: 312 | Evaluated: 88 | Qualified: 14 | Ambiguous: 22 | Disqualified: 52 | Errors: 0"*
5. OpenClaw attaches the results CSV as a file in the same message

**Scheduling:** The candidate can schedule recurring runs without touching any code. For example: `~schedule daily at 9 AM` creates a cron job that fires the pipeline every morning and delivers the results automatically.

**The JHA Skill File**

OpenClaw is generic — it doesn't know anything about job pipelines by default. The team wrote a custom skill file (`skills/job-harvest/SKILL.md`) that defines every command and exactly how OpenClaw should execute it. This file is version-controlled in the repo and deployed to OpenClaw's plugin directory. Updating the skill's behavior is as simple as editing that file and copying it to OpenClaw.

**Security note:** OpenClaw is locked to a single Telegram user ID (the candidate). No one else can trigger pipeline runs or view results. API keys are never printed in any Telegram message.

---

## 4. End-to-End Data Flow

```
 ┌──────────────┐         ┌────────────────────────────────────────────┐
 │   Job Board  │         │            COLLECTION PIPELINE             │
 │  (Workday,   │──fetch──▶  Fetch → Deduplicate → Insert → Pre-filter │
 │  Greenhouse, │         └──────────────────────┬─────────────────────┘
 │   LinkedIn)  │                                │ pending jobs
 └──────────────┘                                ▼
                             ┌──────────────────────────────────────────┐
                             │           ATS SCORING ENGINE             │
                             │  Read JD + Resume                        │
                             │      → AI extracts evidence JSON         │
                             │      → Pydantic validates schema         │
                             │      → Python computes score + bucket    │
                             │      → Proof rows saved to DB            │
                             └──────────────────────┬───────────────────┘
                                                    │ scored evaluations
                                                    ▼
                             ┌──────────────────────────────────────────┐
                             │             SUPABASE DATABASE            │
                             │  jobs · job_evaluations                  │
                             │  ats_requirement_matches                 │
                             │  openclaw_agent_runs                     │
                             └──────────────────────┬───────────────────┘
                                                    │ read-only views
                                                    ▼
                             ┌──────────────────────────────────────────┐
                             │               DASHBOARD                  │
                             │  Approved Jobs · All Jobs · ATS Summary  │
                             │  Resumes · Analytics · Run History       │
                             └──────────────────────────────────────────┘
                                                    │
                                                    ▼
                                             Candidate reviews
                                            and applies manually
```

---

## 5. Scoring Model

The ATS score is a number from 0 to 100 calculated entirely by Python. It represents how well a candidate's profile matches the job requirements across four dimensions.

### Score Formula

```
ATS Score = (Tech Stack × 45%) + (Seniority × 30%) + (Domain × 15%) + (Clearance × 10%)
```

### What Each Dimension Measures

| Dimension | Weight | What the AI Evaluates |
|---|---|---|
| **Tech Stack** | 45% | Programming languages, frameworks, tools, platforms |
| **Seniority** | 30% | Years of experience, leadership scope, complexity of past work |
| **Domain** | 15% | Industry or business domain familiarity (e.g. fintech, healthcare) |
| **Security Clearance** | 10% | Whether required clearance level is held |

> **Neutral fallback:** If a job does not require domain expertise or security clearance, those dimensions are automatically set to 70 — the candidate is not penalized for something the job doesn't ask for.

### Decision Buckets

| Bucket | Meaning | Threshold |
|---|---|---|
| ✅ **QUALIFIED** | Strong match — worth applying | Score ≥ 70, no hard gate failure |
| ⚠️ **AMBIGUOUS** | Partial match — review carefully | Score 40–69, gaps exist but transferable skills present |
| ❌ **DISQUALIFIED** | Not a fit | Score < 40, or a hard gate was failed |

### Hard Gates (Automatic Disqualification)

These override the score entirely:

- Active security clearance required (candidate doesn't hold one)
- ITAR / Export Control citizenship requirements
- Work authorization conflicts
- Mandatory degrees or licenses the candidate doesn't have

> **Note:** Location and on-site requirements are **not** hard gates. They reduce the score but never force automatic disqualification.

---

## 6. Decision Modes

The scoring engine supports three operational modes, configurable without code changes:

| Mode | Behavior | Use Case |
|---|---|---|
| **Practical** (default) | Forgives minor gaps. Years-of-experience gaps and missing preferred skills reduce the score but do not auto-disqualify. | Normal job search — balanced, avoids over-filtering |
| **Strict** | Any required skill gap or YoE gap forces automatic DISQUALIFIED | Competitive markets where every requirement is non-negotiable |
| **Aggressive** | Lower thresholds, heavily favors candidate | Exploratory mode when trying to cast a wider net |

---

## 7. External Service Dependencies

| Service | Purpose | Required? |
|---|---|---|
| **Apify** | Scrapes job boards on demand | Yes — no Apify means no job collection |
| **Supabase** | Hosted PostgreSQL database | Yes — all state lives here |
| **LLM Provider** | AI evidence extraction | Yes — one of Anthropic, OpenAI, OpenRouter, Groq, Ollama |
| **OpenClaw.ai** | Pipeline operator interface — triggers runs, manages schedules via cron, delivers Telegram notifications with results CSV after each run. A custom skill (`skills/job-harvest/SKILL.md`) handles all pipeline operations. | No — pipeline runs standalone without it, but all scheduling and Telegram delivery requires it |

The LLM provider is fully swappable — switching from one provider to another requires only a change to environment variables, no code modifications.

---

## 8. Deployment Overview

```
┌─────────────────────────────────────────────────────────────────────┐
│  LOCAL / SERVER                       │  CLOUD SERVICES             │
│                                       │                             │
│  ┌────────────────┐                   │  ┌─────────────────────┐   │
│  │  Python Backend │──────────────────▶  │  Supabase (DB)      │   │
│  │  (Pipeline +    │                   │  │  PostgreSQL + Auth  │   │
│  │   Scoring)      │                   │  └─────────────────────┘   │
│  └────────────────┘                   │                             │
│                                       │  ┌─────────────────────┐   │
│  ┌────────────────┐                   │  │  Apify (Scraper)    │   │
│  │  Docker        │──────────────────▶  │  Job board actors   │   │
│  │  Dashboard     │                   │  └─────────────────────┘   │
│  │  (Next.js)     │                   │                             │
│  └────────────────┘                   │  ┌─────────────────────┐   │
│                                       │  │  LLM Provider       │   │
│  ┌────────────────┐                   │  │  (Anthropic / OpenAI│   │
│  │  OpenClaw      │                   │  │  / OpenRouter / etc)│   │
│  │  (local agent) │                   │  └─────────────────────┘   │
│  │  + Telegram    │                   │                             │
│  └────────────────┘                   │  ┌─────────────────────┐   │
│                                       │  │  Telegram           │   │
│                                       │  │  (notifications +   │   │
│                                       │  │   CSV delivery)     │   │
│                                       │  └─────────────────────┘   │
└───────────────────────────────────────┴─────────────────────────────┘
```

The backend (pipeline + scoring) runs as a Python process on any machine — laptop, server, or cloud VM. The dashboard is containerized with Docker and can be deployed anywhere that supports Docker.

---

## 9. Security Architecture

This section documents how credentials are managed, what data leaves the machine, and where the current security posture has gaps relevant to production deployment.

---

### 9.1 Secret Management

All credentials are stored in environment files that are excluded from version control by `.gitignore`. No secret has ever been committed to the repository.

| Credential | File | Used By | Gitignored? |
|---|---|---|---|
| `SUPABASE_URL` | `.env` (backend), `dashboard/.env.local` | Python pipeline, Next.js dashboard | ✅ Yes |
| `SUPABASE_SERVICE_ROLE_KEY` | `.env` (backend), `dashboard/.env.local` | Python pipeline, Next.js dashboard | ✅ Yes |
| `APIFY_TOKEN` | `.env` | Fetch stage only (`src/fetch/apify_client.py`) | ✅ Yes |
| `ANTHROPIC_API_KEY` | `.env` | LLM client (`src/llm/llm_client.py`) | ✅ Yes |
| `OPENAI_API_KEY` / others | `.env` | LLM client (provider-specific) | ✅ Yes |
| `telegram.chat_id` | `config/openclaw.yaml` | Orchestrator (sends notifications) | ❌ No — not a secret, but user-specific |
| OpenClaw Telegram bot token | `~/.openclaw/openclaw.json` | OpenClaw agent only | N/A — outside the repo entirely |

**What is committed to the repository:**
- `config/openclaw.yaml` — contains `telegram.chat_id` and `openclaw_bin` path. Neither is a secret — the chat_id is a Telegram user ID, not an auth credential.
- `config/agent.yaml`, `config/profile.yaml`, `config/phrase_lists.yaml` — configuration only, no credentials.

**OpenClaw workspace files** (`~/.openclaw/workspace/`) are local machine files, outside the repo. The `AGENTS.md` safety rules explicitly prohibit the agent from printing `SUPABASE_SERVICE_ROLE_KEY`, `ANTHROPIC_API_KEY`, or any other API key in any Telegram message or reply.

---

### 9.2 Data Flow — What Leaves the Machine

Understanding what data is transmitted to external services is critical for a production deployment.

```
┌─────────────────────────────────────────────────────────────────────┐
│  DATA LEAVING THE LOCAL MACHINE                                      │
│                                                                      │
│  → Apify (cloud scraper)                                             │
│    What: Job title search terms, location filters, Apify actor config│
│    NOT sent: Resume, candidate profile, API keys                     │
│                                                                      │
│  → Supabase (cloud database)                                         │
│    What: Full job postings (JD text, company, location, URL),        │
│           evaluation results, proof rows, run logs                   │
│    Auth: SUPABASE_SERVICE_ROLE_KEY (bypasses RLS — admin-level)     │
│                                                                      │
│  → LLM Provider (Anthropic / OpenAI / OpenRouter / etc.)            │
│    What: Full job description text + full resume text (every call)   │
│    ⚠️  This includes PII from the resume: name, contact info,        │
│       employment history, education, skills                          │
│    NOT sent: Supabase credentials, Apify token                       │
│                                                                      │
│  → Telegram (via OpenClaw)                                           │
│    What: Pipeline run summaries (counts only), results CSV file      │
│    NOT sent: API keys, secrets, full job descriptions, resume text   │
└─────────────────────────────────────────────────────────────────────┘
```

**LLM and PII:** Every evaluation call sends the candidate's full resume to the configured LLM provider. For a personal tool this is the candidate's own data. For a multi-user product, this becomes a significant data privacy obligation — each user's resume is sent to a third-party AI provider on every evaluation cycle. This must be disclosed in any terms of service or privacy policy.

**Supabase data at rest:** Job descriptions, evaluation scores, proof rows, and resume text are all stored in Supabase. Supabase is SOC 2 Type II certified and encrypts data at rest, but the data residency region depends on the Supabase project configuration (default: US East).

---

### 9.3 Database Access Controls

**Current posture:** Both the Python backend and the Next.js dashboard use `SUPABASE_SERVICE_ROLE_KEY`. This key bypasses Row Level Security (RLS) entirely — it has unrestricted read and write access to all tables.

| Layer | Key Used | RLS Active? | Scope |
|---|---|---|---|
| Python backend | `SUPABASE_SERVICE_ROLE_KEY` | ❌ Bypassed | Full read/write on all tables |
| Next.js dashboard (server components) | `SUPABASE_SERVICE_ROLE_KEY` | ❌ Bypassed | Full read/write on all tables |
| Next.js dashboard (browser/client) | None — key never sent to browser | N/A | No direct Supabase access |

**Why the dashboard uses the service role key:** The dashboard queries Supabase views and a small set of tables from Next.js Server Components — these run on the server, not in the user's browser. The key is never embedded in client-side JavaScript or sent to the browser. However, because the key is used server-side, any request that reaches the Next.js server can query any data.

**Critical gap for production:** The dashboard currently has **no authentication layer**. Any user who can reach the dashboard URL can read all jobs, evaluations, and resume data, and can execute the Cleanup page deletion operations. For a personal self-hosted tool this is acceptable. For a multi-user product or any internet-facing deployment, authentication must be added before the service role key is used.

---

### 9.4 Dashboard Security Boundary

The dashboard enforces the following at the application level (not the database level):

| Operation | Allowed via Dashboard | Notes |
|---|---|---|
| Read job evaluations and scores | ✅ Yes | Via read-only Supabase views |
| Write `is_bookmarked` | ✅ Yes | Intentional — user preference |
| Write `notes` | ✅ Yes | Intentional — user annotation |
| Delete stale job records | ✅ Yes (Cleanup page) | Two-step confirm flow, never touches QUALIFIED/AMBIGUOUS |
| Write evaluation scores | ❌ Never | Score columns not writable via dashboard |
| Trigger pipeline runs | ❌ Never | No pipeline execution path in the dashboard |
| Read `.env` or credentials | ❌ Never | Dashboard has no access to the Python backend filesystem |

The Cleanup page includes a two-step Delete → Confirm flow and shows a live preview count before any deletion. Qualified and Ambiguous jobs are explicitly excluded from all cleanup rules at the API route level.

---

### 9.5 Operations Interface Security (OpenClaw / Telegram)

OpenClaw enforces the following security controls:

**User allowlist:** OpenClaw is configured with a numeric Telegram user ID in `~/.openclaw/openclaw.json` (`allowFrom` field). Only messages from that exact Telegram account are processed. Any other Telegram user messaging the bot receives no response.

**AGENTS.md safety rules (always in context):**
- Agent may only write to `config/` — never to `src/`, `scripts/`, or any other directory
- Agent must never print `SUPABASE_SERVICE_ROLE_KEY`, `ANTHROPIC_API_KEY`, or any other API key in any Telegram message
- All config writes require explicit user confirmation before execution
- The agent reads config files fresh before every write — never writes from stale in-memory state

**What OpenClaw can do to the filesystem:** The AGENTS.md instructions restrict file writes to `config/agent.yaml`, `config/profile.yaml`, and `config/openclaw.yaml`. No instruction permits writing to `src/`, `scripts/`, database migration files, or `.env`.

**What OpenClaw cannot do:** It has no direct Supabase access. It cannot read the database, modify evaluations, or delete records. All database interactions happen inside the Python pipeline script, not through OpenClaw's exec tool.

---

### 9.6 What Is Never Stored

| Data | Status |
|---|---|
| Candidate passwords or auth tokens | Never stored — no user auth system exists |
| Raw Apify HTML responses | Stripped to plain text before insert; HTML is discarded |
| LLM prompt text | Not stored — only the structured JSON response is stored |
| API keys | Never stored in the database or in committed files |
| Browser session data | Dashboard has no login, no sessions, no cookies |
| Personal contact info from resume | The resume text is stored in `resume_versions` for evaluation; no separate extraction of name/email/phone |

---

### 9.7 Production Readiness Gaps

For a product deployment, the following gaps must be addressed before exposing the system to multiple users or the public internet:

| Gap | Severity | What It Means |
|---|---|---|
| Dashboard has no authentication | 🔴 Critical | Anyone who can reach the URL can read all data and delete records |
| Dashboard uses service role key | 🔴 Critical | Should switch to anon key + RLS policies per user for multi-tenant |
| Resume PII sent to external LLM | 🟡 High | Requires disclosure; users must consent to their resume being sent to third-party AI providers |
| No dashboard write audit log | 🟡 Medium | Bookmarks, notes, and deletes leave no audit trail in the database |
| Cleanup deletes are irreversible | 🟡 Medium | No soft-delete / recycle bin; deleted jobs cannot be recovered |
| Single-user architecture | 🟡 Medium | One resume, one Telegram ID, one Supabase project — multi-user requires a redesign of the data model and auth layer |
| OpenClaw runs locally | 🟠 Low (for now) | For a hosted product, OpenClaw would need to be moved to a server; the current setup is laptop-dependent |

---

## 10. What Can Be Customized

| What | Where | Requires Code? |
|---|---|---|
| Job title search terms | `config/agent.yaml` | No |
| Job boards to scrape | `config/agent.yaml` | No |
| Candidate eligibility flags (sponsorship, ITAR, clearance) | OpenClaw `~auth-status` via Telegram, or `config/profile.yaml` directly | No |
| LLM provider and model | `.env` file | No |
| Scoring decision mode (practical/strict/aggressive) | `.env` file | No |
| Pre-filter phrase lists | `config/phrase_lists.yaml` | No |
| How many jobs to evaluate per run | `config/openclaw.yaml` | No |
| Pipeline schedules (add / list / cancel cron runs) | OpenClaw `~schedule` command via Telegram | No |

---

## 11. Known Limitations

### 10.1 Calibrated for Technical Roles Only

The scoring formula is designed for software engineers, data engineers, DevOps, and architects. Roles where tech stack is not the primary skill (Business Analyst, Product Manager, Consultant, Program Manager) will receive artificially low scores because Tech Stack carries 45% weight unconditionally.

**Impact:** If used for a non-technical candidate's job search, the system will under-score appropriate jobs and incorrectly label them AMBIGUOUS or DISQUALIFIED.

**Status:** Not a current problem for the intended user. Configurable weights are a planned V2 improvement.

---

### 10.2 Gold Label Dataset Is Small

The accuracy audit has been run against 5 hand-labeled jobs. The current baseline is 80% exact accuracy, 100% precision, 100% recall on qualified decisions.

**Impact:** 5 examples is a smoke test, not a statistical guarantee. We cannot claim production-grade accuracy until the labeled set grows to 20–50 examples.

**Status:** In progress — `data/ats_gold_labels.csv` can be extended incrementally.

---

### 10.3 AI Hallucination Rate

Like any LLM-based system, the AI will occasionally return malformed JSON or misidentify a requirement. The system handles this gracefully — failed evaluations are logged but do not corrupt the database. However, they do consume API credits.

**Impact:** Expect a ~1–2% evaluation failure rate. Failed jobs can be retried on the next cycle.

---

### 10.4 Human Review Is Always Required

The system is a pre-filter, not an autonomous hiring agent. Even `QUALIFIED` jobs require the candidate to review and decide. No auto-apply capability exists and none should be built without explicit user sign-off on each application.

---

### 10.5 Free-Tier LLM Rate Limits

When using free-tier providers (e.g. OpenRouter free models, Groq free tier), rate limits may interrupt a cycle mid-run. The system detects this and logs a warning, but may evaluate fewer jobs than expected in a single cycle. Remaining jobs will be picked up on the next run.

---

## 12. System Metrics and Health

The **Run History** page in the dashboard provides full visibility into every pipeline execution:

| Metric | Where to Find It |
|---|---|
| Jobs fetched per run | Run History → Eye icon → Input count |
| Jobs evaluated per run | Run History → Eye icon → Evaluated count |
| QUALIFIED / AMBIGUOUS / DISQUALIFIED breakdown | Run History → Eye icon |
| Evaluation errors per run | Run History → Eye icon → Errors count |
| Error messages (e.g. quota exhausted) | Run History → Eye icon → Error panel |
| Run duration | Run History → Duration column |
| Model used | Run History → Model column |

---

## 13. Glossary

| Term | Meaning |
|---|---|
| **ATS** | Applicant Tracking System — the software employers use to screen candidates. This system mirrors ATS logic from the candidate's side. |
| **QUALIFIED** | System's recommendation: strong match, worth applying |
| **AMBIGUOUS** | System's recommendation: partial match, candidate should review manually |
| **DISQUALIFIED** | System's recommendation: poor fit or hard disqualifier present |
| **Hard Gate** | A requirement that triggers automatic disqualification regardless of score (e.g. active security clearance required) |
| **Proof Layer** | The database of individual requirement matches — the "show your work" for every score |
| **Pre-filter** | The rule-based stage that discards obvious mismatches before calling the AI |
| **Apify** | The cloud service that scrapes job boards |
| **Supabase** | The cloud database service |
| **LLM** | Large Language Model — the AI model that reads JDs and resumes and extracts structured evidence |
| **Pydantic** | A Python library that validates the AI's JSON output against a strict schema |
| **Decision Mode** | Configurable scoring strictness: practical (default), strict, or aggressive |
| **Run** | One complete cycle: fetch → deduplicate → pre-filter → evaluate → notify |
