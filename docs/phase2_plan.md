Primary Task before we start Phase 2: Disable any mention of Openclaw Agent/ Message Delivery completely. Prune my system completely of OpenClaw and clean my system.

Phase 2:
**Phase 2.1: Single-User Foundation & Hardening**
1. **Server-Side Pagination & Streaming Export (Improvement #13):** ✅ Done — Supabase `.range()` + `count: exact` on all three table pages (`/jobs`, `/approved`, `/ats-summary`). All state (filters + sort + page + page_size) in URL params. Streaming export API routes at `/api/jobs/export`, `/api/approved/export`, `/api/ats-summary/export`. Page size options 25/50/100.
2. **Application Tracker & Retention Pruning (Improvement #14):** ✅ Done — `application_stage` column (7 values: saved/applied/interviewing/offered/rejected/withdrawn/not_applied, default `saved`) on `jobs`. Inline editable stage dropdown in Approved Jobs table rows + stage filter in toolbar (stage change calls `router.refresh()` so filtered rows disappear immediately and counts stay accurate). Editable notes textarea in JobDetail slide panel with explicit Save button (on success updates `selected` in place and calls `router.refresh()` so notes persist across close/reopen without a full page reload). Read-only stage badge in All Jobs and ATS Summary tables. Notes displayed read-only in ProofDrawer. Single `PATCH /api/jobs/[id]` route. Terminal cleanup rule on Cleanup page prunes rejected/withdrawn/not_applied jobs older than N days (default 30).
3. **API Error Sanitization (Improvement #16):** ✅ Done — All Next.js API routes return generic string messages. Raw Supabase/PostgreSQL error objects never reach the client response body.
4. **Prompt Caching (Improvement #1):** ⏸ BACKLOG — Only Anthropic requires explicit `cache_control: {type: "ephemeral"}` on the system prompt block to opt into caching. All other supported providers (OpenAI, OpenRouter, DeepSeek, Qwen) cache automatically at the provider level; no code change unlocks anything for them. Skipped because active provider is Gemma via OpenRouter (caching already transparent). Revisit if/when switching back to `LLM_PROVIDER=anthropic`.
5. **Configuration UI (Improvement #19):** ✅ Done — `pipeline_config` Supabase table (keys: `apify`, `pipeline`, `profile`, each a JSONB blob). `src/config_loader.py` reads from DB at runtime; legacy YAML files superseded. Settings page (`/settings`) has three collapsible section cards with Save buttons calling `PATCH /api/config/[key]`. `phrase_lists.yaml` remains file-based; `actor_id` is stored in the `apify` config row.
6. **Cross-Page Filter & UX Consistency:** ✅ Done — `skipSource` faceted filter pattern on all three pages; stage + source filters added to `/jobs` and `/ats-summary`; URL param names unified (`search`, `eval_from`/`eval_to`); `replaceAll` fix for stage badge labels; ProofDrawer wired into `/jobs` slide panel; `hasFilters` uses `Object.values().some()` on all pages.
7. **Pipeline Dedup Hardening:** ✅ Done — `_normalize_url()` strips tracking params (utm_*, trk, ref, src, gclid, etc.), lowercases host, strips trailing slash. Applied in `normalize_item()` so all dedup layers (in-memory set, DB query, upsert) operate on canonical URLs. NULL listing_link guard added to deduplicator. `insert()` replaced with `upsert(on_conflict=listing_link, ignore_duplicates=True)`.



**Phase 2.2: Multi-Tenant Cutover & Operations**

---

### Overview: What Multi-Tenancy Actually Means

Multi-tenancy is not just authentication. It has four distinct layers that must all be solved together, or data will cross user boundaries:

| Layer | Problem | Solution |
|---|---|---|
| **Identity** | Who is making the request? | Supabase Auth + JWT |
| **Data Routing** | Does every row know who owns it? | `user_id` FK on every table |
| **Pipeline Isolation** | Does the pipeline write to the right user's rows? | `user_id` threaded through all pipeline stages |
| **Dedup Scoping** | Does dedup check only within a user's data? | Dedup query filtered by `user_id` |
| **Job Queue Scoping** | Does eval stage only pick up this user's pending jobs? | `v_pending_jobs` query filtered by `user_id` |
| **Resume Scoping** | Does eval stage load the right user's resume? | Resume query filtered by `user_id` |
| **Analytics Scoping** | Do analytics RPCs aggregate only this user's data? | RPC functions parameterised by `user_id` |
| **API Ownership** | Can a user mutate another user's resource by UUID? | RLS enforced via user JWT (not service role) |
| **Shared Rate Limits** | Can one user's run exhaust LLM quota for all others? | Global concurrency cap + per-user `max_concurrent_evaluations` |

Skip any one of these and users' data mixes or one user degrades another's experience.

---

**6. Authentication, Transport Security, & Consent (Improvements #15 & #17)**

**Authentication Middleware:** ✅ Done
- `dashboard/middleware.ts` — `@supabase/ssr` server client; calls `getUser()` (re-verifies with Supabase server, not local cookie). Guards all pages + `/api/*` routes; unauthenticated traffic → `/login`. Sets `x-pathname` header on every response so root layout can conditionally render Sidebar without client-side hooks.
- `dashboard/app/login/page.tsx` — email/password form. On success, uses `window.location.href` (full reload) so fresh session cookies are picked up by middleware on the next request.
- `dashboard/app/api/auth/logout/route.ts` — POST route; calls `supabase.auth.signOut()`.
- `dashboard/app/api/auth/callback/route.ts` — PKCE code exchange for invite/reset email links. Recovery type → `/auth/reset-password`; others → `/approved`.
- `dashboard/app/auth/reset-password/page.tsx` — password update form with Zod validation (min 8 chars, confirm match).
- `dashboard/lib/supabase/client.ts` — browser-side `createBrowserClient` wrapper.

**Transport Security:** ✅ Done
- `next.config.ts` — HSTS, X-Frame-Options: DENY, X-Content-Type-Options, Referrer-Policy, Permissions-Policy, CSP. CSP includes `'unsafe-eval'` in development only (webpack HMR / React Fast Refresh requires it); production CSP is strict.
- `docker-compose.yml` + `nginx/nginx.conf` — nginx TLS-terminating proxy under `profiles: ["prod"]` (HTTP→HTTPS redirect + proxy to jha-dashboard:3000).

**PII Consent Gate:**
- The pipeline sends full resume text to third-party LLMs. Before a user's profile is activated, the dashboard must capture explicit consent.
- In `app/api/resumes/[id]/activate/route.ts`: require `{ consent: true }` in the request body. If missing or false, return 400. Log the consent timestamp to `resume_versions.consent_given_at` (new column).
- On the frontend (Job Profile page), the Activate button opens a modal with explicit copy: "Your resume will be sent to [LLM provider] for job evaluation. Do you consent?" The API call only fires after the user clicks Confirm.

---

**7. Multi-Tenant Schema & Data Isolation (Improvement #18)**

This is the most consequential change. Every table that holds user data must carry a `user_id` so rows can be owned, queried, and protected independently.

**7a. Schema Extension — add `user_id` to all tables**

```sql
-- All tables get a user_id foreign key
ALTER TABLE jobs                    ADD COLUMN user_id UUID REFERENCES auth.users(id);
ALTER TABLE job_evaluations         ADD COLUMN user_id UUID REFERENCES auth.users(id);
ALTER TABLE ats_requirement_matches ADD COLUMN user_id UUID REFERENCES auth.users(id);
ALTER TABLE resume_versions         ADD COLUMN user_id UUID REFERENCES auth.users(id);
ALTER TABLE pipeline_runs           ADD COLUMN user_id UUID REFERENCES auth.users(id);
ALTER TABLE pipeline_config         ADD COLUMN user_id UUID REFERENCES auth.users(id);

-- Backfill: set all existing rows to the owner's auth UID
-- (run after creating the owner's Supabase Auth account)
UPDATE jobs                    SET user_id = '<owner-auth-uuid>' WHERE user_id IS NULL;
UPDATE job_evaluations         SET user_id = '<owner-auth-uuid>' WHERE user_id IS NULL;
UPDATE ats_requirement_matches SET user_id = '<owner-auth-uuid>' WHERE user_id IS NULL;
UPDATE resume_versions         SET user_id = '<owner-auth-uuid>' WHERE user_id IS NULL;
UPDATE pipeline_runs           SET user_id = '<owner-auth-uuid>' WHERE user_id IS NULL;
UPDATE pipeline_config         SET user_id = '<owner-auth-uuid>' WHERE user_id IS NULL;
```

**7b. Fix the UNIQUE constraint on `jobs`**

The current `UNIQUE(listing_link)` constraint means two users cannot both have the same job URL — the second insert fails. The same job posting must be independently evaluable by each user against their own resume.

```sql
-- Drop the global unique constraint
ALTER TABLE jobs DROP CONSTRAINT jobs_listing_link_key;

-- Replace with a per-user unique constraint
ALTER TABLE jobs ADD CONSTRAINT jobs_listing_link_user_unique
  UNIQUE (listing_link, user_id);
```

Without this change, User B is silently blocked from fetching any job URL that User A already has. The dedup query must also be scoped (see §8c).

**7c. Fix `pipeline_config` — per-user config rows**

Currently `pipeline_config` has a single set of rows keyed by `('apify', ...)`, `('pipeline', ...)`, `('profile', ...)`. For multi-tenant, each user needs their own config rows.

```sql
-- Change the unique constraint from key-only to (user_id, key)
ALTER TABLE pipeline_config DROP CONSTRAINT pipeline_config_pkey;
ALTER TABLE pipeline_config ADD CONSTRAINT pipeline_config_user_key_unique
  UNIQUE (user_id, key);
```

`src/config_loader.py` `load_config(key)` becomes `load_config(key, user_id)` and adds `.eq("user_id", user_id)` to the query. The Settings page in the dashboard reads/writes config rows scoped to `auth.uid()`.

**7d. Enable RLS and author policies**

```sql
-- Enable RLS on all tables
ALTER TABLE jobs                    ENABLE ROW LEVEL SECURITY;
ALTER TABLE job_evaluations         ENABLE ROW LEVEL SECURITY;
ALTER TABLE ats_requirement_matches ENABLE ROW LEVEL SECURITY;
ALTER TABLE resume_versions         ENABLE ROW LEVEL SECURITY;
ALTER TABLE pipeline_runs           ENABLE ROW LEVEL SECURITY;
ALTER TABLE pipeline_config         ENABLE ROW LEVEL SECURITY;

-- Candidates: read and write only their own rows
CREATE POLICY jobs_owner ON jobs
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

-- Repeat for each table above.

-- Org admins: read all rows where org_id matches (phase 2 of multi-tenant, see §10)
-- CREATE POLICY jobs_org_admin ON jobs
--   USING (auth.jwt() ->> 'org_id' = org_id::text AND auth.jwt() ->> 'role' = 'org_admin');
```

**7e. Switch dashboard Supabase client from service role to user JWT**

`dashboard/lib/supabase/server.ts` currently uses `SUPABASE_SERVICE_ROLE_KEY`, which bypasses RLS entirely. After RLS is enabled, switch to the user's session token so policies are enforced:

```ts
// dashboard/lib/supabase/server.ts
import { createServerClient } from '@supabase/ssr'
import { cookies } from 'next/headers'

export async function getSupabaseClient() {
  const cookieStore = await cookies()
  return createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,  // anon key, NOT service role
    { cookies: { getAll: () => cookieStore.getAll(), setAll: ... } }
  )
}
```

The Python pipeline **keeps** `SUPABASE_SERVICE_ROLE_KEY` — it needs to write across user boundaries and must never be subject to RLS. The key difference: the pipeline is responsible for always setting `user_id` correctly on every insert.

**Export routes must also switch.** `/api/jobs/export`, `/api/approved/export`, and `/api/ats-summary/export` currently use the service role key. Once RLS is enabled, these routes must use the user JWT client so each user's export is scoped to their own rows. A service role export route in a multi-tenant deployment means any authenticated user can export all users' job data by hitting the endpoint directly — a silent data exfiltration path.

**7f. Recreate dashboard views to include `user_id`**

All four dashboard views — `v_ranked_jobs`, `v_ats_evaluation_summary`, `v_ats_match_proof`, and `v_all_evaluated_jobs` — must include `user_id` in their SELECT so RLS on the underlying tables propagates correctly through the views. Views in Supabase inherit the RLS of their base tables when `security_invoker = true`. `v_all_evaluated_jobs` (full eval history without `is_latest` filter) is currently absent from the Phase 2.2 migration list; it must be treated identically to the other three views.

```sql
CREATE OR REPLACE VIEW v_ranked_jobs WITH (security_invoker = true) AS
  SELECT ..., j.user_id FROM jobs j JOIN job_evaluations e ON ...;

-- Same pattern for v_ats_evaluation_summary, v_ats_match_proof, v_all_evaluated_jobs
```

**7g. `ats_requirement_matches.resume_id` — no FK constraint in production**

The migration SQL (`add_ats_requirement_matches.sql`) declares `resume_id` with an inline `references public.resume_versions(id) on delete restrict`, but querying `pg_constraint` confirms no FK constraint was actually created on this column in the live DB. Resume deletion is not blocked. No migration needed for this item.

**7h. IDOR vulnerabilities on API routes**

Three API routes accept a resource ID from the URL and currently perform no ownership check — they trust the caller knows a valid UUID:

- `GET /api/proof/[evaluationId]` — any authenticated user can fetch another user's proof rows by guessing a UUID
- `PATCH /api/jobs/[id]` — any authenticated user can update another user's `application_stage` or `notes`
- `DELETE /api/resumes/[id]` and `PATCH /api/resumes/[id]/activate` — same pattern

RLS on the underlying tables fixes this automatically once the dashboard switches from service role key to user JWT (§7e). **These two steps must land together.** Enabling auth without switching the client leaves all IDOR paths open; switching the client without RLS breaks all reads.

**7i. Analytics RPCs are not user-scoped**

The 9 aggregate SQL functions in `add_analytics_rpcs.sql` have no `user_id` parameter and no `WHERE user_id = ...` filter. With multiple tenants, the Analytics page would display merged totals across all users — every user sees everyone's pipeline statistics as their own. Each RPC must be extended with a `p_user_id UUID` parameter and a corresponding `WHERE user_id = p_user_id` clause. The dashboard calls these RPCs passing `auth.uid()`.

**7j. `is_latest` has no DB-level uniqueness guarantee**

`job_evaluations.is_latest` is a boolean flag with no partial unique index. If two pipeline workers for the same user race to mark evaluations for the same job as `is_latest = true`, both rows are committed successfully — the DB does not reject the second write. Dashboard views that join on `is_latest = true` return two rows for the same job: duplicate job cards and inflated counts. Fix:

```sql
CREATE UNIQUE INDEX CONCURRENTLY job_evaluations_one_latest_per_job
  ON job_evaluations (job_id, user_id)
  WHERE is_latest = true;
```

This index enforces at the DB level that only one `is_latest = true` row can exist per `(job_id, user_id)` pair. The pipeline's existing pattern of setting all other rows to `is_latest = false` before inserting the new latest evaluation continues to work — the index just adds the safety guarantee.

---

**8. Multi-Tenant Pipeline Execution & Data Routing**

This is where data pollution happens if not done correctly. The pipeline must know which user it is running for at every stage, and must never read or write another user's rows.

**8a. `user_profiles` table — the scheduler's source of truth**

```sql
CREATE TABLE user_profiles (
  user_id     UUID PRIMARY KEY REFERENCES auth.users(id),
  is_active   BOOLEAN NOT NULL DEFAULT true,
  -- Optional: per-user schedule override
  schedule_cron TEXT,
  created_at  TIMESTAMPTZ DEFAULT now()
);
```

The scheduler queries this table to discover which users should have a pipeline run triggered. One row per tenant.

**8b. Pipeline orchestrator — thread `user_id` through every stage**

`run_full_cycle(config, user_id)` is the new signature. Every sub-stage function receives `user_id` and uses it for both reads and writes:

```
Scheduler discovers N active users
  └─ for each user_id:
       run_full_cycle(config, user_id=uid)
         ├─ fetch_stage    → Apify run with user's own search config
         ├─ dedup_stage    → SELECT listing_link WHERE user_id = uid
         ├─ insert_stage   → INSERT jobs WITH user_id = uid
         ├─ prefilter_stage→ UPDATE jobs WHERE user_id = uid AND prefilter_decision = 'not_run'
         ├─ eval_stage     → SELECT resume WHERE user_id = uid AND is_active = true
         │                 → INSERT job_evaluations WITH user_id = uid
         │                 → INSERT ats_requirement_matches WITH user_id = uid
         │                 → INSERT pipeline_runs WITH user_id = uid
         └─ export_stage   → SELECT v_ranked_jobs WHERE user_id = uid
```

No stage touches any row except the current user's. Concurrent runs for different users are safe because they write to disjoint `user_id` partitions.

**8c. `v_pending_jobs` is not user-scoped — silent data pollution bug**

In `run_evaluation_stage()`:
```python
supabase.table("v_pending_jobs").select("*").order("priority").limit(max_jobs)
```
No `user_id` filter. With multiple active users, User A's pipeline picks up User B's pending jobs and evaluates them against User A's resume. The results are written back with User A's `user_id`. User B's jobs are marked `evaluated` or `error` by the wrong pipeline run — silently, with no error raised. Fix: add `.eq("user_id", user_id)` to the pending jobs query and ensure the view itself includes `user_id` in its SELECT.

**8d. Resume loading in the eval stage is not user-scoped**

```python
supabase.table("resume_versions").select("*").eq("is_active", True).limit(1)
```
No `user_id` filter. If two users each have an active resume, this returns whichever the DB returns first — User A's pipeline could evaluate jobs using User B's resume, producing wrong ATS scores with no visible error. Fix: add `.eq("user_id", user_id)` to this query.

**`is_active` deactivation must also be user-scoped.** When a user activates a new resume, the activate route sets `is_active = false` on all other resume versions for that user. The query must be:
```sql
UPDATE resume_versions SET is_active = false
WHERE user_id = <current_user_id> AND id != <new_resume_id>
```
Without the `WHERE user_id = ...` clause, activating your own resume would deactivate the active resume of every other user. Verify this filter is in place in `dashboard/app/api/resumes/[id]/activate/route.ts` before multi-tenant goes live.

**8e. Dedup must be scoped per user**

This is the most non-obvious data-pollution vector. The current dedup query:
```python
client.table("jobs").select("listing_link").in_("listing_link", batch)
```
returns ALL users' jobs. User A's seen URLs would block User B from fetching the same postings. Fix:
```python
client.table("jobs").select("listing_link").in_("listing_link", batch).eq("user_id", user_id)
```
Now each user's dedup is scoped to their own `jobs` rows. The same job URL can and should exist independently for multiple users.

**`increment_seen_batch` RPC is not user-scoped.** After dedup identifies duplicates, `deduplicator.py` calls:
```python
client.rpc("increment_seen_batch", {"p_links": dup_links, "p_now": now}).execute()
```
The SQL function behind this RPC updates `seen_count` and `last_seen_at` on `jobs` rows matching `p_links` without any `user_id` filter — it increments seen counts for all users who have that URL, not just the current user. User A's duplicates would bump User B's `seen_count`. Fix: add `p_user_id UUID` parameter to the `increment_seen_batch` RPC function in `schema_dedup_helpers.sql` and add `AND user_id = p_user_id` to the UPDATE WHERE clause. The Python call becomes:
```python
client.rpc("increment_seen_batch", {"p_links": dup_links, "p_now": now, "p_user_id": user_id}).execute()
```

**8f. Config loading must be scoped per user**

```python
# src/config_loader.py
def load_config(key: str, user_id: str) -> dict:
    client.table("pipeline_config")
        .select("value")
        .eq("key", key)
        .eq("user_id", user_id)
        .single()
```

**8g. `PIPELINE_USER_ID` env var for the transition period**

During the window between enabling multi-tenant schema and building the full scheduler, set `PIPELINE_USER_ID=<owner-auth-uuid>` in `.env`. The pipeline passes this value as `user_id` to every stage. Single-user runs continue to work exactly as before. When the scheduler is added, `PIPELINE_USER_ID` is retired and replaced by the `user_profiles` query.

**8h. Celery task retry safety — stale `in_progress` rows**

If a Celery worker crashes mid-evaluation (after marking jobs `in_progress` but before completing), Celery retries the task from the top. The retry re-fetches from Apify and re-runs dedup (catches already-inserted jobs), but the stale `in_progress` rows are invisible to `v_pending_jobs` — they are permanently skipped and never evaluated. Fix: at the start of `run_evaluation_stage()`, reset any `in_progress` rows belonging to this user back to `pending` before querying `v_pending_jobs`:
```python
supabase.table("jobs").update({"agent_status": "pending"}).eq("user_id", user_id).eq("agent_status", "in_progress").execute()
```

**8i. LLM API rate limits are shared across all concurrent user pipelines**

All users' pipeline tasks share the same `ANTHROPIC_API_KEY` / `OPENAI_API_KEY`. Ten users each running 5 concurrent LLM evaluations = 50 simultaneous requests under one API key. A large run by one user can rate-limit every other user's concurrent run. The existing `stop_on_quota_error` flag halts the current run but does not prevent other concurrent runs from hitting the same wall. Mitigations:
- Set `max_concurrent_evaluations` per-user (already in `pipeline_config`) — enforce it strictly via the `asyncio.Semaphore`
- Add a global semaphore across all user tasks at the scheduler level to cap total simultaneous LLM calls
- Long-term: per-user API keys stored in `pipeline_config`, loaded at eval stage start

**8j. `phrase_lists.yaml` is a shared global — no per-user pre-filter**

All users' pre-filter (FR-10 sponsorship, FR-11 ITAR, FR-12 clearance) is governed by a single `config/phrase_lists.yaml` file. There is no per-user phrase configuration. For multi-tenant:

- If all tenants share identical eligibility requirements (e.g. everyone needs sponsorship filtering and no one has active clearance), a shared file is acceptable for MVP.
- If tenants have different eligibility needs (one user requires sponsorship, another does not), phrase lists must move to `pipeline_config` as a `phrase_lists` JSONB row per user.
- Note: the `descriptionExclusionSearch` field in the Apify `pipeline_config` row serves a similar keyword-exclusion purpose and is already per-user via the config table. It overlaps with `phrase_lists.yaml` for content-based filtering. These two mechanisms should be documented as distinct in scope (Apify-side search filter vs. Python-side post-fetch filter) to avoid confusion. Unifying them into `pipeline_config` long-term is the cleaner path.

Decision required before multi-tenant cutover: accept shared phrase lists (MVP, simpler) or move to per-user `pipeline_config` row (required if tenants have different eligibility profiles).

**8k. Scheduler implementation**

Recommended progression:
- **Phase 1 (now):** cron + systemd calling `run_pipeline.py --user-id $PIPELINE_USER_ID`. Zero new infra.
- **Phase 2 (multi-tenant live):** Celery + Redis. One Celery Beat schedule triggers `discover_and_dispatch()` which queries `user_profiles` and enqueues one `run_pipeline_for_user.delay(user_id=uid)` task per active user. Workers run pipelines concurrently, each fully isolated.
- **Phase 3 (cloud-native):** AWS EventBridge + Lambda or Cloud Scheduler + Cloud Run. Pay-per-run, no infra management.

---

**9. Data Maintenance — Cleanup Must Be User-Scoped**

The Cleanup page (`/api/cleanup`) currently deletes jobs matching a rule without any user filter. Once multi-tenant is live, a cleanup run must only delete the requesting user's rows. The RLS policy on `jobs` enforces this automatically once the dashboard switches to user JWT. No code change needed in the cleanup route itself — the Supabase client's JWT context limits the DELETE scope.

For the Python-side cleanup (if any future scripts prune old rows), they must also filter by `user_id`:
```python
client.table("jobs").delete().in_("application_stage", ["rejected", "withdrawn"]).lt("date_added", cutoff).eq("user_id", user_id)
```

**`pipeline_runs` must be user-scoped for run history**

Without `user_id` on `pipeline_runs`, the Analytics page would aggregate run statistics across all users. Add `user_id` to the table and ensure the analytics RPCs filter by `auth.uid()` (via RLS on the view).

**`pipeline_runs.resume_id ON DELETE SET NULL` — historical run data orphaned**

`pipeline_runs.resume_id` has `ON DELETE SET NULL`. Deleting a resume nullifies `resume_id` on all past pipeline run records — you can no longer tell which resume was active during a historical run, which matters for understanding why a job scored the way it did at the time. Options: (a) keep `ON DELETE SET NULL` but add a `resume_snapshot JSONB` column to `pipeline_runs` that stores the resume name/version at run time; (b) change to `ON DELETE RESTRICT` so resumes with run history cannot be deleted. Option (a) is recommended — it preserves auditability without blocking deletes.

**Performance: missing indexes on high-churn tables**

The `jobs` table has no secondary indexes beyond the PK and the `listing_link` unique constraint. With multiple tenants querying by `user_id`, `prefilter_decision`, `agent_status`, `final_bucket`, `application_stage`, and `source`, every query is a full table scan. Required indexes (all `CONCURRENTLY` to avoid table locks):

```sql
-- Pipeline reads: dedup, prefilter, eval stage
CREATE INDEX CONCURRENTLY jobs_user_status_idx
  ON jobs (user_id, prefilter_decision, agent_status);

-- Dashboard reads: filter by stage, bucket
CREATE INDEX CONCURRENTLY jobs_user_stage_bucket_idx
  ON jobs (user_id, application_stage, final_bucket);

-- job_evaluations: most common lookup is by job + is_latest
CREATE INDEX CONCURRENTLY job_evaluations_job_latest_idx
  ON job_evaluations (job_id, is_latest);

-- ats_requirement_matches: ProofDrawer loads all rows for one evaluation
CREATE INDEX CONCURRENTLY ats_proof_eval_idx
  ON ats_requirement_matches (evaluation_id);
```

Add these as a dedicated `add_performance_indexes.sql` migration, run after the RLS migrations so the indexes are built on the final schema.

---

**10. Security & Observability Gaps (Skill Review Findings)**

Items identified by secure-code-guardian + fullstack-guardian review that are not covered in §6–9 above.

**★ H1 — Rate limiting on auth endpoints**

`/login` and `/api/auth/*` have no brute-force protection. An attacker can attempt unlimited password guesses. Fix: add rate limiting at the middleware or Vercel Edge layer — 10 attempts per 15 minutes per IP. Next.js options: `next-rate-limit`, Vercel Edge middleware `waitUntil`, or an upstream proxy rule in nginx.

**★ L1 — PATCH/DELETE silently return 200 on 0 rows**

When RLS filters out a row (e.g. user tries to update another user's job), Supabase returns success with an empty data array — no error. The API route returns 200. Not a security gap, but misleading. Add a row-count check after each mutating query: if `data` is empty or null, return 404. Applies to `PATCH /api/jobs/[id]` and `DELETE /api/resumes/[id]`.

**★ L2 — `jha_last_active` inactivity cookie is unsigned**

The cookie holds a millisecond epoch timestamp with no HMAC. An attacker who obtains both the Supabase session cookie and this cookie (requires session hijack — httpOnly prevents JS access) could set the timestamp forward and extend the session beyond the inactivity window. Fix: sign the value with `HMAC-SHA256` using a server-side secret (`SESSION_COOKIE_SECRET` env var). Verify the signature in middleware before trusting the timestamp.

**★ L3 — `PIPELINE_USER_ID` not validated at startup**

A misconfigured `.env` (wrong UUID, typo, stale value) causes the pipeline to silently write all rows under the wrong `user_id`. Fix: at the start of `run_pipeline.py`, query `auth.users` to confirm the UUID exists. If not found, raise `ValueError` and exit before any pipeline stage runs.

**★ L4 — GDPR consent record is incomplete**

`consent_given_at` timestamp records when consent was given but not what was consented to. For a proper audit trail add:
- `consent_provider TEXT` — which LLM provider was configured at activation time (e.g. `anthropic/claude-sonnet-4-6`)
- `consent_text_version TEXT` — version identifier of the disclosure text shown in the modal (increment this whenever the consent copy changes)

SQL migration: `ALTER TABLE resume_versions ADD COLUMN consent_provider TEXT, ADD COLUMN consent_text_version TEXT;`
Activate route: read `LLM_PROVIDER` + `LLM_MODEL` from env and write alongside `consent_given_at`.

**★ L5 — No consent withdrawal mechanism**

GDPR grants the right to withdraw consent at any time. Currently, the only way to stop a profile from being sent to an LLM is to delete it. Add a "Withdraw consent" action on the profile page that: sets `is_active = false`, nulls `consent_given_at`, `consent_provider`, `consent_text_version`. The profile remains in the DB (data is not deleted); it just cannot be used for evaluation until the user re-consents.

**★ L6 — No `user_id` in pipeline log output**

All pipeline `print()` statements have no user context. In multi-tenant mode, logs from two concurrent user runs are interleaved with no way to separate them. Fix: prefix every stage log line with `[user_id[:8]]` (first 8 chars of UUID is sufficient for identification). Fold into the Week 3 threading work — thread `user_id` through stage functions and prepend to every print.

**★ L7 — `print()` instead of Python `logging` module**

`print()` has no log levels (DEBUG/INFO/WARNING/ERROR), no timestamps, and no structured fields. Structured logs are required for any production observability tooling (Datadog, CloudWatch, Loki). Fix: replace all `print()` calls in the pipeline with `logging.getLogger(__name__)` calls at the appropriate level. Add a `logging.basicConfig` in entry-point scripts with format `%(asctime)s %(levelname)s [%(user_id)s] %(message)s` using a `LoggerAdapter` that injects `user_id`.

**★ A1 — Scheduler architecture decision (must resolve before Week 4)**

The plan commits to Celery + Redis. Skill review flags this as potentially over-engineered for the current scale:

| Option | Infra added | Right when |
|---|---|---|
| FastAPI + APScheduler | 1 service (FastAPI) | <50 users, single-machine deployment, want simplicity |
| Celery + Redis | 2 services (worker + Redis) | Need distributed workers, task retries with backoff, horizontal scaling |

Both options support the same `PIPELINE_USER_ID` → `user_profiles` migration path. The "Run Pipeline" button in the dashboard calls `POST /api/pipeline/run` → FastAPI HTTP endpoint OR Celery task enqueue — the Next.js side is identical either way. Decision must be made before Week 4 build starts.

---

**11. Notification Layer**

The pipeline previously delivered run summaries via Telegram (removed with OpenClaw). Replacement:

- **Email via Resend** — after `run_full_cycle()` completes, send a summary email to the user's registered email address: QUALIFIED count, AMBIGUOUS count, DISQUALIFIED count, error count, link to dashboard. One API call per run. No infra.
- **In-app notification badge** — Supabase Realtime subscription on `pipeline_runs` WHERE `user_id = auth.uid()`. When a new row with `status = 'completed'` appears, show a toast and update a notification badge in the nav. No polling needed.
- Both can coexist; Resend is the MVP.

User-to-notification mapping: Resend sends to the email on the Supabase Auth user record. For multi-tenant, each user gets their own email. No shared notification channel.

---

**11. Agency Analytics Dashboard (B2B2C Extension)**

Depends on: multi-tenant schema (#7) + RLS + `org_id` concept.

**org_id — the agency layer**

An agency manages multiple candidates. Each candidate's rows carry both `user_id` (the candidate) and `org_id` (the agency). Agency admins have a JWT claim `role = org_admin` and an `org_id`.

```sql
ALTER TABLE jobs     ADD COLUMN org_id UUID;
ALTER TABLE resume_versions ADD COLUMN org_id UUID;
-- Etc.

-- Org admin RLS policy: see all rows where org_id matches
CREATE POLICY jobs_org_admin ON jobs
  USING (
    (auth.jwt() ->> 'role') = 'org_admin'
    AND org_id = (auth.jwt() ->> 'org_id')::uuid
  );
```

**`/org-admin` route**

New Next.js Server Component route, accessible only to `org_admin` JWT role. Middleware must check the role claim and redirect non-admins. Queries the `jobs` table (constrained by `org_id` via RLS) and renders:
- Candidate funnel chart: count of jobs per `application_stage` per candidate
- Pipeline activity timeline per candidate
- Aggregate QUALIFIED/AMBIGUOUS/DISQUALIFIED breakdown across the org

Uses the existing `add_analytics_rpcs.sql` aggregate functions, extended with an `org_id` parameter.

---

## Migration Run Order (Phase 2.2)

Apply in Supabase SQL editor in this order:

1. `add_user_id_columns.sql` — add `user_id` to all tables (jobs, job_evaluations, ats_requirement_matches, resume_versions, pipeline_runs, pipeline_config); backfill owner UUID
3. `fix_listing_link_unique.sql` — drop global `UNIQUE(listing_link)`, add `UNIQUE(listing_link, user_id)`
4. `fix_pipeline_config_unique.sql` — change `pipeline_config` PK/unique from `key`-only to `(user_id, key)` (breaking change — requires backfill in step 2 first)
5. `add_consent_column.sql` — add `consent_given_at TIMESTAMPTZ` to `resume_versions`
6. `enable_rls_policies.sql` — enable RLS + create policies for jobs, job_evaluations, ats_requirement_matches, resume_versions, pipeline_runs, pipeline_config
7. `update_views_security_invoker.sql` — recreate all four dashboard views (`v_ranked_jobs`, `v_ats_evaluation_summary`, `v_ats_match_proof`, `v_all_evaluated_jobs`) with `security_invoker = true`; add `user_id` to SELECT on all views
8. `update_analytics_rpcs_user_scoped.sql` — add `p_user_id UUID` parameter + `WHERE user_id = p_user_id` to all 9 analytics RPC functions
9. `update_pending_jobs_view_user_id.sql` — add `user_id` to `v_pending_jobs` SELECT so eval stage can filter by it
10. `update_dedup_rpc_user_scoped.sql` — add `p_user_id UUID` to `increment_seen_batch` RPC + `AND user_id = p_user_id` to its UPDATE clause
11. `add_is_latest_unique_index.sql` — `CREATE UNIQUE INDEX CONCURRENTLY` on `job_evaluations (job_id, user_id) WHERE is_latest = true`
12. `add_user_profiles.sql` — create `user_profiles` scheduler table
13. `add_performance_indexes.sql` — secondary indexes on `jobs` and `job_evaluations` for multi-tenant query performance
14. `add_org_id_columns.sql` — add `org_id` to relevant tables (defer until agency feature)

---

## Build Order

```
Immediate (pre-Phase 2.2, safe to run now)
        Add is_latest partial unique index          ✅ Done [add_is_latest_unique_index.sql]

Week 1  Prompt Caching (#1)                        ⏸ BACKLOG — Anthropic-only; active provider is OpenRouter/Gemma
        Security headers + HSTS (#17)               ✅ Done [next.config.ts + nginx]
        Auth middleware + login page (#15 auth)     ✅ Done [middleware.ts + /login + /auth/callback + /auth/reset-password]
                                                           Note: CSP uses 'unsafe-eval' in dev only (webpack HMR); prod CSP is strict

Week 2  PII consent gate (#15 consent)              ✅ Done [activate route requires {consent:true} + consent modal + add_consent_column.sql; also fixed missing user_id on resume INSERT + activate deactivation scoped to user]
        Schema migrations + backfill                ✅ Done [add_user_id_columns.sql, backfill_user_id.sql, fix_unique_constraints.sql]
        Enable RLS + policies                       ✅ Done [enable_rls_policies.sql]
        Recreate all five views (security_invoker)  ✅ Done [recreate_views_security_invoker.sql — includes v_pending_jobs]
        Update analytics RPCs to SECURITY INVOKER   ✅ Done [update_rpcs_user_scoped.sql]
        Update v_pending_jobs to include user_id    ✅ Done [part of recreate_views_security_invoker.sql]
        Update increment_seen_batch + p_user_id     ✅ Done [part of update_rpcs_user_scoped.sql]
        Switch dashboard client to user JWT         ✅ Done [dashboard/lib/supabase/server.ts — anon key + @supabase/ssr cookies]
        Switch export routes to user JWT            ✅ Done [all export routes use await getSupabaseClient()]
        Inactivity session timeout (2h default)     ✅ Done [dashboard/middleware.ts — jha_last_active cookie, SESSION_INACTIVITY_TIMEOUT_MINUTES]
        Password reset flow                         ✅ Done [middleware exempts /api/auth/*; "Forgot password?" link on login page calls resetPasswordForEmail with PKCE redirectTo]
                                                           ✅ Tested end-to-end — reset email received, PKCE callback exchanged, password updated, login with new password confirmed
        *** IDOR paths closed — auth + RLS + client switch landed together ***

Week 3  --- Dashboard fixes first (do before Python work) ---
        Rate limiting on /api/auth/callback         ✅ Done [middleware.ts in-process bucket (10 req/15 min/IP); nginx limit_req_zone same limit in prod; logout intentionally excluded — users must always be able to sign out; logout routes through /api/auth/logout server route so sidebar never calls supabase.auth.signOut() directly] ★ H1
        PATCH/DELETE return 404 on 0 rows affected  ✅ Done [api/jobs/[id] adds .select('id') + empty-data check; api/resumes/[id] PATCH maps PGRST116 → 404; DELETE guards !resume → 404] ★ L1
        Sign jha_last_active cookie with HMAC       ✅ Done [middleware.ts — Web Crypto HMAC-SHA256; tampered cookie forces immediate sign-out; missing cookie (fresh login) issues a fresh stamp; SESSION_COOKIE_SECRET env var required] ★ L2
                                                           ⚠️  Known gap: deleting the cookie cannot be distinguished from a fresh login without server-side session state. A deleted cookie resets the inactivity timer. Closing this requires storing last_active in the DB (e.g. user_profiles.last_active_at) and checking it in middleware — deferred to a future hardening pass if inactivity enforcement becomes a hard requirement.
                                                           Side-fix: SidebarWrapper.tsx (client component, usePathname) replaces the server-side x-pathname header check in layout.tsx so the sidebar correctly disappears on client-side redirects to /login without a flash.
        --- Python pipeline user_id threading ---
        Add PIPELINE_USER_ID to .env + validate UUID exists in auth.users at startup ✅ Done [run_pipeline.py + run_cycle.py — uuid.UUID() format check + auth.admin.get_user_by_id() existence check; exits with clear error on missing/invalid/unknown UUID] ★ L3
        Thread user_id through Python pipeline      ✅ Done [user_id param added to all stage functions in pipeline_orchestrator.py, deduplicator.py, inserter.py, pre_filter.py, config_loader.py; user_id written to job_evaluations/ats_requirement_matches/pipeline_runs inserts]
        Scope dedup query + increment_seen_batch    ✅ Done [deduplicator.py — .eq("user_id") on SELECT; p_user_id on increment_seen_batch RPC]
        Scope v_pending_jobs + resume queries       ✅ Done [pipeline_orchestrator.py — .eq("user_id") on v_pending_jobs and resume_versions; stale in_progress reset at eval stage start]
        Fix pipeline_config loading                 ✅ Done [config_loader.py — load_config(key, user_id) adds .eq("user_id", user_id)]
        Fix is_active deactivation in activate route ✅ Done (Week 2) [activate route already scoped: .eq("user_id", user.id)]
        Replace print() with logging module + thread user_id into all log output ✅ Done [all pipeline files — logging.getLogger(__name__) throughout; [user_id[:8]] prefix on all stage log lines] ★ L6 L7
        Add performance indexes                     ✅ Done [add_performance_indexes.sql — jobs_user_status_idx, jobs_user_stage_bucket_idx, job_evaluations_job_latest_idx, ats_proof_eval_idx; setup/02_indexes.sql updated for fresh DBs]
        --- Compliance ---
        GDPR consent record: add consent_provider + consent_text_version columns ✅ Done [add_consent_audit_columns.sql — ALTER TABLE resume_versions ADD COLUMN consent_provider TEXT, consent_text_version TEXT; setup/01_tables.sql updated for fresh DBs] ★ L4
        Consent withdrawal mechanism                ✅ Done [api/resumes/[id]/withdraw-consent/route.ts — sets is_active=false, nulls consent fields; ResumeManager.tsx — ShieldOff button + ConfirmModal; only visible when resume is active + has consent_given_at] ★ L5

Week 4  Architecture decision: FastAPI manual trigger chosen — no APScheduler/Celery needed at current scale ✅ Done ★ A1
        Manual run trigger: POST /pipeline/run (FastAPI) + POST /api/pipeline/run (Next.js proxy) ✅ Done [src/api/server.py + deployment/jha-api.service; Bearer token auth; UUID validation]
        "Run Pipeline" button in dashboard + auto-refresh Run History page ✅ Done [wired to FastAPI; 409/429 errors surfaced to UI with correct messages]
        Per-user cooldown (120 min) + daily run cap (3/day)              ✅ Done [platform_config: per_user_cooldown_minutes + daily_cap_per_user; _check_cooldown/_check_daily_cap pure functions; 16 unit tests; daily cap resets at midnight Eastern]
        Max evaluations ceiling + max concurrent evaluations ceiling     ✅ Done [platform_config: max_evaluations_ceiling=50, max_concurrent_evaluations_ceiling=5; enforced in orchestrator + settings UI + /api/config/[key] route; 11 unit tests]
        Global concurrent runs cap (DB-controlled, operator-adjustable)  ✅ Done [platform_config: global_concurrent_runs_cap=5; _check_global_cap in server.py; checked before per-user guards; fail-open on DB error; 11 unit tests]
        Timezone standardization — all dashboard dates in America/New_York ✅ Done [transforms.ts formatDate(); CleanupPage; SettingsPage last-saved; server.py daily cap midnight boundary]
        429 error detail pass-through to dashboard UI                    ✅ Done [route.ts reads body.detail from FastAPI instead of hardcoded string]
        Deployment plan + CloudFormation IaC design                      ✅ Done [docs/deployment-plan.md — Amplify Hosting + EC2 t3.medium; two CloudFormation templates; full prerequisite checklist]
        user_profiles table + scheduled dispatcher  ⏸ BACKLOG — manual dashboard trigger is sufficient for current scale (<10 users); revisit when automated scheduled runs are needed
        Phrase lists decision: shared or per-user   ⏸ BACKLOG — accepted shared phrase_lists.yaml for MVP; all current users share identical eligibility requirements
        Notification layer — Resend email           ⏸ BACKLOG
        In-app notification badge (Realtime)        ⏸ BACKLOG

Week 5  /org-admin route + org_id schema            ⏸ BACKLOG [2–3 days]
        Agency funnel chart                         ⏸ BACKLOG [2 days]

Deployment  IaC (CloudFormation): infra/ec2.yaml + infra/amplify.yaml  ⏸ TODO — dedicated deployment session; see docs/deployment-plan.md
            Codebase prerequisite: conditional output: "standalone" in next.config.ts (condition on AMPLIFY_APP_ID)  ⏸ TODO
            Supabase prerequisite: run add_platform_evaluation_ceilings.sql + add_global_concurrent_cap.sql  ⏸ TODO
            Merge dev_phase2.2 → main before first Amplify deploy  ⏸ TODO
```
