# Pipeline Improvement Ideas

Captured from design review — not yet prioritized or scheduled.

---

## LLM Cost

### 1. Prompt Caching
**What:** The system prompt + resume text is identical for every job evaluated in a single run. Providers like Anthropic support caching the system prompt so you pay full token price once and ~10% for all subsequent calls in the same run.

**Impact:** High — directly proportional to jobs per run. With 50 jobs, this cuts input token cost by ~90% for the repeated portion.

**Effort:** Low — no architecture change needed, just add `cache_control` headers to the API call.

---

### 2. Two-Stage LLM Call (Profile Metadata Gate First)
**What:** Currently the LLM extracts full proof rows (10 requirement matches, scores, reasoning) even for jobs that immediately fail on profile metadata grounds (sponsorship conflict, "no OPT", citizenship requirement). Those proof rows are worthless — the job is DISQUALIFIED regardless.

Split into two calls:
- **Call 1 (cheap):** Profile metadata gate check only. Does the JD conflict with the candidate's work authorization, ITAR status, or clearance? If yes → DISQUALIFIED immediately, skip Call 2.
- **Call 2 (full):** Only for jobs that passed Call 1. Full proof extraction, dimension scores, requirement matches.

**Impact:** High for candidates with restrictive authorization constraints (OPT, H1B holders) — potentially eliminates 20–40% of full LLM calls.

**Effort:** Medium — requires splitting the prompt and adding a lightweight first-pass schema.

**Relationship to pre-filter:** Pre-filter catches phrase-exact matches cheaply before any LLM call. Call 1 catches nuanced/paraphrased cases the pre-filter misses. Call 2 runs only on genuinely viable jobs.

---

### 3. Two-Tier Model Evaluation
**What:** Run a cheap/fast model first to do a quick pre-score (dimension scores only, no proof rows). Only jobs scoring above a threshold (e.g. 40+) get the full proof extraction call with the primary model.

**Impact:** Medium — saves cost at scale by throwing away obvious mismatches before spending full tokens.

**Effort:** Medium — requires a second model config and a lightweight scoring-only prompt.

---

## LLM Reliability

### 4. JSON Mode / Structured Outputs
**What:** Most providers (OpenAI, Anthropic, Gemini) support a native JSON output mode that forces valid JSON regardless of model behavior. Eliminates schema validation failures caused by models omitting required fields or wrapping output in markdown fences.

**Impact:** High — eliminates the entire class of `schema_error` evaluation failures seen with models like DeepSeek.

**Effort:** Low — provider-level flag, no prompt changes needed.

---

### 5. Per-Job Retry on Schema Failure
**What:** Currently a single schema or parse failure marks the job as `error` and it stays that way until the next full cycle. Add one silent retry with a slightly higher temperature to recover transient failures automatically.

**Impact:** Medium — reduces manual intervention and jobs stuck in error state between cycles.

**Effort:** Low — a simple retry loop around the LLM call in the orchestrator.

---

## LLM Quality

### 6. Two-Pass Requirement Extraction
**What:** Currently the LLM does everything in one shot — extract requirements from JD, match each against resume, generate evidence quotes, assign scores, produce reasoning. Splitting into two narrower calls reduces hallucination:
- **Pass 1:** Extract a structured list of requirements from the JD only.
- **Pass 2:** For each requirement, match against the resume with evidence.

**Impact:** Medium — narrower tasks per call improve schema compliance and evidence quality.

**Effort:** High — requires redesigning the prompt, schema, and orchestrator flow.

---

### 7. Chain-of-Thought for Hard Gate Detection
**What:** Force the LLM to reason through hard gate detection step by step before outputting the boolean, rather than outputting `hard_disqualifier: true/false` directly. Hard gates are the highest-stakes decision and currently the most inconsistently evaluated across models.

**Impact:** Medium — improves accuracy on the most consequential field in the evaluation.

**Effort:** Low — prompt change only, no schema or code changes needed.

---

## Summary Table

---

## Pipeline

### 8. Normalise `posted_at` into a Proper Date Column
**What:** `posted_at` is currently stored as raw text from Apify (inconsistent formats: `"2 days ago"`, `"June 3"`, `"2026-05-28"`). This prevents reliable sorting by actual posting date. Normalising it to a `date` or `timestamptz` column during insert would allow the pending jobs queue to prioritise truly fresh postings over recently-fetched-but-old ones.

**Impact:** Medium — improves job freshness ordering; currently we sort by `date_added` (fetch time) as a proxy, which is good enough but not exact when Apify occasionally surfaces older listings.

**Effort:** Medium — requires a new migration, normalisation logic in the inserter, and handling the variety of date string formats Apify returns per source.

---

## Schema

### 9. Relax `requirement_type` to `str`
**What:** `requirement_type` on `LLMRequirementMatch` is currently a strict `Literal[...]` enum. Any value the LLM invents that isn't in the list (e.g. `"PLATFORM"`, `"FRAMEWORK"`, `"DATABASE"`) causes a schema validation error and marks the entire job evaluation as failed. Since `requirement_type` is a display/filter field only and never used in the scoring formula, there is no correctness reason to hard-gate it. Changing it to `str` (with the existing importance/type swap validator retained) means new types flow through to the proof drawer without any code change.

**Impact:** Medium — eliminates a recurring class of schema errors as the model encounters new role types (cloud, embedded, non-technical, etc.).

**Effort:** Low — one-line type change in `LLMRequirementMatch`; prompt already lists known types as examples so model guidance is unchanged.

---

## Dashboard

### 10. Light Mode / Dark Mode Toggle
**What:** Add a theme toggle that flips a `dark` class on `<html>` and persists preference to `localStorage`. Requires adding `darkMode: 'class'` to Tailwind config and adding semantic dark/light pairs (`dark:bg-zinc-900 bg-white`, etc.) across all ~15–20 component files.

**Impact:** Low — cosmetic preference feature.

**Effort:** Medium — mechanical but wide-surface find-and-replace across all components.

---

### 11. Switch to Full Light Mode
**What:** Replace all dark Tailwind classes with light equivalents globally (e.g. `bg-zinc-900` → `bg-white`, `text-zinc-200` → `text-zinc-800`). Simpler than a toggle — single pass, no dual-theming. Alternatively, use a `prefers-color-scheme` CSS media query in `globals.css` to respect OS setting automatically with zero per-component changes.

**Impact:** Low — cosmetic preference feature.

**Effort:** Low (OS media query approach) / Medium (full class replacement).

---

## Summary Table

| # | Improvement | Impact | Effort | Type |
|---|---|---|---|---|
| 1 | Prompt caching | High | Low | Cost |
| 2 | Two-stage LLM call (profile gate first) | High | Medium | Cost + Quality |
| 3 | Two-tier model evaluation | Medium | Medium | Cost |
| 4 | JSON mode / structured outputs | High | Low | Reliability |
| 5 | Per-job retry on schema failure | Medium | Low | Reliability |
| 6 | Two-pass requirement extraction | Medium | High | Quality |
| 7 | Chain-of-thought for hard gates | Medium | Low | Quality |
| 8 | Normalise posted_at to date column | Medium | Medium | Pipeline |
| 9 | Relax requirement_type to str | Medium | Low | Reliability |
| 10 | Light/Dark mode toggle | Low | Medium | Dashboard |
| 11 | Switch to full light mode | Low | Low–Medium | Dashboard |
