Primary Task before we start Phase 2: Disable any mention of Openclaw Agent/ Message Delivery completely. Prune my system completely of OpenClaw and clean my system.

Phase 2:
**Phase 2.1: Single-User Foundation & Hardening**
1. **Server-Side Pagination & Streaming Export (Improvement #13):** ✅ Done — Supabase `.range()` + `count: exact` on all three table pages (`/jobs`, `/approved`, `/ats-summary`). All state (filters + sort + page + page_size) in URL params. Streaming export API routes at `/api/jobs/export`, `/api/approved/export`, `/api/ats-summary/export`. Page size options 25/50/100.
2. **Application Tracker & Retention Pruning (Improvement #14):** ✅ Done — `application_stage` column (7 values: saved/applied/interviewing/offered/rejected/withdrawn/not_applied, default `saved`) on `jobs`. Inline editable stage dropdown in Approved Jobs table rows + stage filter in toolbar (stage change calls `router.refresh()` so filtered rows disappear immediately and counts stay accurate). Editable notes textarea in JobDetail slide panel with explicit Save button (on success updates `selected` in place and calls `router.refresh()` so notes persist across close/reopen without a full page reload). Read-only stage badge in All Jobs and ATS Summary tables. Notes displayed read-only in ProofDrawer. Single `PATCH /api/jobs/[id]` route. Terminal cleanup rule on Cleanup page prunes rejected/withdrawn/not_applied jobs older than N days (default 30).
3. **API Error Sanitization (Improvement #16):** Mask raw PostgreSQL errors in Next.js API routes to prevent schema information leakage.
4. **Prompt Caching (Improvement #1):** Add `cache_control` headers to the LLM client to reduce token costs per run.
5. **Configuration UI (Improvement #19):** ✅ Done — `pipeline_config` Supabase table (keys: `apify`, `pipeline`, `profile`, each a JSONB blob). `src/config_loader.py` reads from DB at runtime; legacy YAML files superseded. Settings page (`/settings`) has three collapsible section cards with Save buttons calling `PATCH /api/config/[key]`. `phrase_lists.yaml` remains file-based; `actor_id` is a constant in `apify_client.py`.



**Phase 2.2: Multi-Tenant Cutover & Operations**

**6. Authentication, Transport Security, & Consent (Improvements #15 & #17)**
*   **Authentication Middleware:** Integrate an auth provider (e.g., Supabase Auth, Clerk) into the Next.js middleware. Unauthenticated traffic must redirect to a login page, and all `/api/*` routes—especially `/api/cleanup`—must validate session tokens before execution.
*   **Transport Security:** Next.js serves HTTP natively and does not terminate TLS. To protect session tokens over the network, enforce HTTPS via a reverse proxy and append `Strict-Transport-Security: max-age=31536000; includeSubDomains` to `next.config.js`.
*   **Explicit Consent Gate:** The pipeline transmits full resumes to third-party LLMs. Before a user profile is activated, the UI must capture explicit consent for this PII transmission to satisfy the high-severity privacy gap.

**7. Multi-Tenant Schema & RLS (Improvement #18)**
*   **Schema Extension:** Migrate the candidate profile data from flat files into a new `user_profiles` database table. Append `user_id` and `org_id` foreign keys to the `jobs`, `job_evaluations`, `ats_requirement_matches`, and `resume_versions` tables.
*   **RLS Policy Cutover:** Remove the `SUPABASE_SERVICE_ROLE_KEY` from the Next.js application. Switch the dashboard to use the authenticated per-user JWT. Author Supabase Row Level Security (RLS) policies that permit candidates to read/write only their own `user_id` rows, and permit `org_admin` users to read rows matching their `org_id`.

**8. Multi-Tenant Pipeline Execution & Scheduling**
*   **Scheduler Integration:** Replace your manual Phase 2.1 CLI executions by building a centralized task scheduler (e.g., Celery, AWS EventBridge).
*   **Codebase Decoupling:** Refactor the Python entry point (`scripts/openclaw_entrypoint.py`) to query the `user_profiles` table and iterate the fetch-and-evaluate cycle for every active `user_id`, rather than reading from a single local `config/profile.yaml`. 
*   **Schema Decoupling:** Rename the `pipeline_runs` logging table to support agent-agnostic execution batches. 

**9. Figuring out a notification layer**
*   **Notification Layer:** OpenClaw delivers run summaries and CSVs via Telegram. You must engineer a replacement delivery system (e.g., SendGrid for email or an in-app alert system) to notify candidates or agencies when new jobs are processed.

**10. Agency Analytics Dashboard (B2B2C Extension)**
*   **Analytics View:** Create a new Next.js Server Component route (e.g., `/org-admin`) restricted to users with the `org_admin` role.
*   **Funnel Tracking:** Query the `jobs` table, automatically constrained by the `org_admin` RLS policies. Aggregate the `application_stage` column to render a candidate funnel chart tracking activity from `saved` through terminal stages.