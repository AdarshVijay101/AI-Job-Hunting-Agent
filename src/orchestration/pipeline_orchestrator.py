"""
JHA Pipeline Orchestrator
"""

import logging
import os
import sys
import json
import csv
import re

logger = logging.getLogger(__name__)
from datetime import datetime, timezone
from pydantic import ValidationError

from src.db import get_supabase_client, get_platform_config
from src.contracts.job_evaluation_contract import (
    LLMEvaluationResponse,
    build_computed_evaluation,
)
import asyncio
from src.llm.llm_client import call_llm_raw_async, build_response_format
from src.fetch.apify_client import fetch_jobs
from src.pipeline.deduplicator import deduplicate
from src.pipeline.inserter import insert_jobs
from src.pipeline.pre_filter import run_prefilter

ATS_PROOF_LAYER_ENABLED = os.getenv("ATS_PROOF_LAYER_ENABLED", "false").lower() == "true"

def _build_stage_result(stage_name: str, status: str, input_count=0, output_count=0, error_count=0, started_at=None, errors=None):
    if errors is None:
        errors = []
    if started_at is None:
        started_at = datetime.now(timezone.utc).isoformat()
    return {
        "stage_name": stage_name,
        "status": status,
        "input_count": input_count,
        "output_count": output_count,
        "error_count": error_count,
        "started_at": started_at,
        "completed_at": datetime.now(timezone.utc).isoformat(),
        "errors": errors
    }


# ─── LLM Helpers ────────────────────────────────────────────────────────
def extract_json_object(raw_text: str) -> dict:
    text = raw_text.strip()
    if text.startswith("```json"):
        text = text[7:]
    elif text.startswith("```"):
        text = text[3:]
    if text.endswith("```"):
        text = text[:-3]
    text = text.strip()
    try:
        return json.loads(text)
    except json.JSONDecodeError:
        pass
    match = re.search(r"\{[\s\S]*\}", text)
    if match:
        return json.loads(match.group())
    raise json.JSONDecodeError("No JSON object found in LLM output", text, 0)


def flatten_llm_json(d: dict) -> dict:
    """Lift nested sections the LLM groups by prompt section headers to top level.

    Some models wrap fields in objects keyed by the section name from the prompt
    (e.g. "requirement_flags", "skill_analysis"). This normalises them back to
    the flat structure Pydantic expects.
    """
    result = dict(d)

    # Lift boolean gate flags
    if "requirement_flags" in result and isinstance(result["requirement_flags"], dict):
        for k, v in result.pop("requirement_flags").items():
            if k not in result:
                result[k] = v

    # Lift skill arrays
    if "skill_analysis" in result and isinstance(result["skill_analysis"], dict):
        for k, v in result.pop("skill_analysis").items():
            if k not in result:
                result[k] = v

    # Lift self-assessment; also remap "bucket" → "llm_claimed_bucket"
    if "self_assessment" in result and isinstance(result["self_assessment"], dict):
        sa = result.pop("self_assessment")
        for k, v in sa.items():
            canonical = "llm_claimed_bucket" if k == "bucket" else k
            if canonical not in result:
                result[canonical] = v

    # Lift reasoning object (model wraps reasoning string + risk_notes + recommended_next_action)
    if "reasoning" in result and isinstance(result["reasoning"], dict):
        rd = result.pop("reasoning")
        for k, v in rd.items():
            if k not in result:
                result[k] = v

    # Drop keys that are not part of the output schema
    for drop_key in ("profile_metadata", "work_authorization"):
        result.pop(drop_key, None)

    return result


def build_system_prompt(resume_text: str) -> str:
    return f"""You are an expert technical recruiter and hiring manager conducting a detailed JD-to-resume match evaluation.

EVALUATION DIMENSIONS (score each 0-100 as an integer):
1. tech_stack_score: How well the candidate's technical skills match the JD requirements.
2. seniority_score: How well the candidate's experience level matches the JD's seniority expectations (years of experience, leadership, scope).
3. domain_score: How well the candidate's industry/domain experience matches (0 if no domain context in JD).
4. clearance_score: How well the candidate meets any security clearance requirements (0 if no clearance context).
5. overall_fit_score: Your holistic assessment of overall fit.

REQUIREMENT FLAGS (boolean true/false):
- domain_required: Does the JD explicitly require specific domain/industry experience?
- clearance_required: Does the JD mention any security clearance?
- explicit_clearance_required: Does the JD require active clearance as a hard requirement?
- hard_disqualifier: Set true ONLY for: missing active security clearance, US citizenship/ITAR conflicts, work authorization conflicts, missing mandatory license/certification/degree, OR a years-of-experience gap greater than 1 year (e.g. candidate has 3.5 years, JD requires 6+ years → hard gate; candidate has 3.5 years, JD requires 5 years → hard gate; candidate has 3.5 years, JD requires 4 years → NOT a hard gate, score penalty only). Location and onsite requirements are NEVER a hard gate — governed entirely by the RELOCATION RULES below, score penalty only. DO NOT set true for missing preferred skills or missing a single framework/tool if transferable skills exist.
- sponsorship_conflict: Set true ONLY when the JD contains explicit disqualifying language AND the candidate's work authorization conflicts with it. Never infer a company's sponsorship policy from general knowledge. If the JD is silent on sponsorship, you MUST set this false.
- itar_conflict: Does the JD involve ITAR/export-controlled work requiring US person status?

PROFILE METADATA & RELOCATION RULES:
The candidate's resume may contain a "Relocation Preference" field in the PROFILE METADATA section. Use it as ground truth. The value will be one of: ANYWHERE_US, LIMITED, REMOTE_ONLY, NO.
- CRITICAL: Location is NEVER a hard_disqualifier unless the JD contains an explicit local-residency requirement such as "local candidates only" or "must currently reside in [city/state]". An onsite-only requirement is NOT a hard gate. "No relocation assistance" is a company benefits policy — it is NEVER a hard gate trigger on its own.
- Relocation Preference = ANYWHERE_US: Candidate is open to relocate anywhere in the US at their own expense. Never flag onsite roles in other states as a conflict or hard gate. "No relocation assistance" or "relocation not provided" is a company benefits policy — it is NOT a candidate location constraint and must NOT reduce the location score. Only penalize if the JD explicitly requires the candidate to already reside within commuting distance.
- Relocation Preference = LIMITED: Candidate can relocate only to locations listed in "Relocation Locations". Flag a location conflict only if the job location is not in that list. Not a hard gate — reduce score instead.
- Relocation Preference = REMOTE_ONLY: Candidate will not relocate. Onsite roles in other cities are a conflict — reduce score, but do NOT set hard_disqualifier unless the JD explicitly excludes remote.
- Relocation Preference = NO: Candidate will not relocate. Onsite roles outside their current city reduce score but are NOT a hard gate.
- If no Relocation Preference field is present: mark location as uncertain with match_strength WEAK or PARTIAL — never NONE, never hard_disqualifier.

WORK AUTHORIZATION RULES:
The candidate's resume may contain a "Work Authorization" field in the PROFILE METADATA section. Use it as ground truth — do NOT infer visa status from university name, graduation year, or any other resume context.
- OPT EAD / STEM OPT with Needs H-1B Sponsorship = No: Candidate is already authorized without H-1B. "No H-1B sponsorship" is NOT a conflict. "No OPT", "no STEM OPT", or "US citizen/permanent resident only" ARE hard gates.
- OPT EAD / STEM OPT with Needs H-1B Sponsorship = Yes: Candidate requires H-1B sponsorship. "No H-1B sponsorship", "no sponsorship", "no OPT", "no STEM OPT", or "US citizen/permanent resident only" are ALL hard gates.
- H-1B: Candidate requires employer H-1B sponsorship. "No sponsorship" or "no H-1B" phrases are hard gates.
- Green Card / Permanent Resident: No sponsorship needed. "US citizen only" is a hard gate; "no sponsorship" is NOT.
- US Citizen: No restrictions. No work authorization hard gates apply.
- TN Visa: Authorized to work without H-1B. Similar rules to OPT — "no TN" or "US citizen/PR only" are hard gates.
- If no Work Authorization field is present: set sponsorship_conflict based on evidence only; do NOT assume a conflict from university or student status alone.
- CRITICAL — EVIDENCE-ONLY RULE: If the JD contains no sponsorship-related language whatsoever (no "no sponsorship", "US citizens only", "no OPT", "no STEM OPT", "must be authorized to work without sponsorship", "US person required"), you MUST set sponsorship_conflict: false. Do NOT infer that a company won't sponsor because of company size, industry, or general hiring norms. Only set sponsorship_conflict: true when the JD explicitly contains a disqualifying phrase AND that phrase conflicts with the candidate's work authorization status.

SKILL ANALYSIS (arrays of strings):
- matched_required_skills: Skills from the JD "required" section that the candidate demonstrably has.
- missing_required_skills: Skills from the JD "required" section that the candidate lacks or has no evidence of.
- matched_preferred_skills: Skills from the JD "preferred/nice-to-have" section that the candidate has.
- missing_preferred_skills: Skills from the JD "preferred/nice-to-have" section that the candidate lacks.
- evidence_quotes: Direct quotes from the resume supporting key skill matches (max 5).

REASONING:
- reasoning: 2-4 sentence analysis of the candidate's fit, strengths, and gaps. For years-of-experience gaps: if the gap is ≤ 1 year, reduce seniority_score and use REQUIRED importance in proof rows — do NOT set hard_disqualifier. If the gap is > 1 year, set hard_disqualifier: true and classify the YoE requirement as HARD_GATE in proof rows. Missing preferred skills should never set hard_disqualifier. Missing one tool/framework should not set hard_disqualifier when transferable skills exist.
- risk_notes: Array of risk factors or concerns (empty array if none).
- recommended_next_action: One of "Strong Apply", "Apply", "Apply with Caution", "Skip", "Hard Skip".
- hard_disqualifier_reason: If hard_disqualifier is true, explain why. null if false.

SELF-ASSESSMENT (for comparison only — final scores are computed by Python, not by you):
- llm_claimed_ats_score: Your estimated overall ATS match score (0-100 as a number).
- llm_claimed_bucket: Your classification: "qualified", "ambiguous", or "disqualified".

REQUIREMENT-BY-REQUIREMENT PROOF (requirement_matches):
For every important requirement in the JD, include one object in the requirement_matches array:

- requirement_type: The CATEGORY of this requirement. Must be one of: "SKILL", "TOOL", "EXPERIENCE", "RESPONSIBILITY", "DOMAIN", "CLEARANCE", "LOCATION", "AUTHORIZATION", "EDUCATION", "CERTIFICATION", "OTHER". Do NOT use importance values (like PREFERRED, REQUIRED) here.
- requirement_importance: The PRIORITY/IMPORTANCE level. Must be one of: "HARD_GATE", "REQUIRED", "RESPONSIBILITY", "PREFERRED". Do NOT use type values (like SKILL, TOOL) here.
  **CRITICAL:** If the JD says "plus," "nice to have," "preferred," "bonus," or "desired," it MUST be classified as "PREFERRED". Missing PREFERRED requirements must NEVER trigger a hard_disqualifier.
  **YoE RULE:** Years-of-experience requirements are "REQUIRED" if the candidate's gap is ≤ 1 year. They are "HARD_GATE" only if the candidate's gap is > 1 year. Never classify YoE as HARD_GATE just because the JD words it strongly — calculate the actual gap first.
- requirement_text: The exact or closely paraphrased requirement from the JD.
- matched: true if the candidate meets this requirement, false otherwise.
- match_strength: One of "EXACT", "STRONG", "PARTIAL", "WEAK", "NONE".
  **CRITICAL:** If a candidate lacks the exact PREFERRED requirement but has adjacent/related evidence (e.g. healthcare analytics instead of medical device software), give WEAK or PARTIAL credit, not NONE.
- jd_evidence_quote: Direct quote from the JD stating this requirement (keep it short — ideally one sentence).
- resume_evidence_quote: Direct quote from the resume proving the match (null if no evidence; keep it short — ideally one sentence).
- explanation: Why this match strength was chosen.
- uncertainty_reason: If match is uncertain, explain why (null if confident).

REQUIREMENT_MATCHES SIZE RULES:
- Include at most 10 requirement_matches.
- Prioritize HARD_GATE first, then REQUIRED, then RESPONSIBILITY, then PREFERRED.
- Keep jd_evidence_quote and resume_evidence_quote short, ideally one sentence.
- Do not include duplicate requirements.
- If the JD has many similar requirements, merge them into one concise requirement.

PROOF RULES:
- No resume_evidence_quote means match_strength cannot be EXACT or STRONG.
- Do not infer hidden domain requirements from company industry.
- Domain experience matters only if explicitly required in the JD text.
- Do not give full credit for keyword-only matches without project/work evidence.
- Prefer work/project evidence over generic skill-list mentions.
- Hard gates must be explicitly supported by JD quotes.
- You provide structured evidence only. Python computes the final ATS score, decision, and per-requirement points.
- Do NOT include score_awarded or max_score in your output. Python computes these fields.

OUTPUT JSON SCHEMA — copy this exact flat structure. Do NOT nest fields under section headings:
{{
  "tech_stack_score": 0,
  "seniority_score": 0,
  "domain_score": 0,
  "clearance_score": 0,
  "overall_fit_score": 0,
  "domain_required": false,
  "clearance_required": false,
  "explicit_clearance_required": false,
  "hard_disqualifier": false,
  "hard_disqualifier_reason": null,
  "sponsorship_conflict": false,
  "itar_conflict": false,
  "matched_required_skills": [],
  "missing_required_skills": [],
  "matched_preferred_skills": [],
  "missing_preferred_skills": [],
  "evidence_quotes": [],
  "reasoning": "",
  "risk_notes": [],
  "recommended_next_action": "",
  "llm_claimed_ats_score": 0,
  "llm_claimed_bucket": "",
  "requirement_matches": []
}}

CRITICAL OUTPUT RULES:
1. Output ONLY a single valid raw JSON object.
2. Do NOT wrap in markdown code fences (no ```json).
3. Do NOT include any text before or after the JSON.
4. All scores must be integers 0-100.
5. All boolean fields must be true or false (not strings).
6. Do NOT nest fields — every key above must appear at the top level of the JSON object. Do NOT create wrapper objects like "requirement_flags", "skill_analysis", "self_assessment", or "reasoning" as object keys.
7. Do NOT add any fields not listed in the schema above. Extra fields will cause a validation error.
8. The requirement_matches array must be included (can be empty if no requirements found).

Candidate Resume:
{resume_text}"""

def build_user_prompt(job: dict) -> str:
    return f"""Job Title: {job.get('job_title', 'Unknown')}
Company: {job.get('company_name', 'Unknown')}
Pre-filter Decision: {job.get('prefilter_decision', 'not_run')}
Disqualifier Flags: {json.dumps(job.get('disqualifier_flags', []))}

Job Description:
{job.get('jd', 'No description available.')}"""


# ─── Removed provider-specific LLM implementations ────────────────────────


def is_quota_error(e: Exception) -> bool:
    err_str = str(e).lower()
    if any(kw in err_str for kw in ("quota", "billing", "rate limit", "overloaded")):
        return True
    try:
        import openai
        if isinstance(e, openai.RateLimitError):
            return True
        if hasattr(e, "status_code") and e.status_code in (402, 429, 529):
            return True
    except ImportError:
        pass
    try:
        import anthropic
        if isinstance(e, anthropic.RateLimitError):
            return True
        if hasattr(e, "status_code") and e.status_code in (402, 429, 529):
            return True
    except ImportError:
        pass
    return False


def save_failed_evaluation(supabase, job_id, run_id, provider, model_name, raw_response, parse_status, parse_error, user_id):
    now_iso = datetime.now(timezone.utc).isoformat()
    supabase.table("job_evaluations").insert({
        "job_id": job_id,
        "user_id": user_id,
        "agent_run_id": run_id,
        "model_name": model_name,
        "llm_output": {"raw_response": raw_response[:10000] if raw_response else None},
        "reasoning_summary": f"Failed ({parse_status}): {str(parse_error)[:2000]}",
        "is_latest": False,
        "evaluated_at": now_iso,
        "ats_score": 0,
        "decision": "DISQUALIFIED",
        "hard_gate_found": False,
    }).execute()
    supabase.table("jobs").update({"agent_status": "error"}).eq("id", job_id).eq("user_id", user_id).execute()


def save_valid_evaluation(supabase, job_id, run_id, provider, model_name, resume_id, raw_response, computed, parsed_json, user_id):
    now_iso = datetime.now(timezone.utc).isoformat()
    supabase.table("job_evaluations").update({"is_latest": False}).eq("job_id", job_id).eq("user_id", user_id).execute()

    disqualification_reasons = []
    if computed.hard_disqualifier:
        disqualification_reasons.append("HARD_DISQUALIFIER")
    if computed.sponsorship_conflict:
        disqualification_reasons.append("SPONSORSHIP_CONFLICT")
    if computed.itar_conflict:
        disqualification_reasons.append("ITAR_CONFLICT")
    if computed.computed_ats_score < 55:
        disqualification_reasons.append(f"LOW_ATS_SCORE({computed.computed_ats_score})")

    eval_data = {
        "job_id": job_id,
        "user_id": user_id,
        "resume_id": resume_id,
        "agent_run_id": run_id,
        "model_name": model_name,
        "llm_output": parsed_json,
        "ats_score": computed.computed_ats_score,
        "decision": computed.final_bucket,
        "confidence": computed.overall_fit_score,
        "tech_stack_score": computed.tech_stack_score,
        "seniority_score": computed.seniority_score,
        "domain_score": computed.domain_score,
        "clearance_score": computed.clearance_score,
        "overall_fit_score": computed.overall_fit_score,
        "matched_required_skills": computed.matched_required_skills,
        "missing_required_skills": computed.missing_required_skills,
        "matched_preferred_skills": computed.matched_preferred_skills,
        "missing_preferred_skills": computed.missing_preferred_skills,
        "hard_gate_found": computed.hard_disqualifier,
        "hard_gate_phrase": computed.hard_disqualifier_reason,
        "risk_flags": computed.risk_notes,
        "disqualification_reasons": disqualification_reasons,
        "reasoning_summary": computed.reasoning,
        "recommendation": computed.recommended_next_action,
        "top_strengths": computed.matched_required_skills[:5],
        "top_gaps": computed.missing_required_skills[:5],
        "is_latest": True,
        "evaluated_at": now_iso,
    }
    eval_resp = supabase.table("job_evaluations").insert(eval_data).execute()
    eval_id = eval_resp.data[0]["id"]

    supabase.table("jobs").update({
        "latest_ats_score": computed.computed_ats_score,
        "final_bucket": computed.final_bucket,
        "latest_evaluated_at": now_iso,
        "agent_status": "evaluated",
    }).eq("id", job_id).eq("user_id", user_id).execute()

    if ATS_PROOF_LAYER_ENABLED and computed.requirement_matches:
        try:
            proof_rows = []
            for rm in computed.requirement_matches:
                proof_rows.append({
                    "evaluation_id": eval_id,
                    "job_id": job_id,
                    "user_id": user_id,
                    "resume_id": resume_id,
                    "requirement_type": rm.requirement_type,
                    "requirement_importance": rm.requirement_importance,
                    "requirement_text": rm.requirement_text,
                    "matched": rm.matched,
                    "match_strength": rm.match_strength,
                    "jd_evidence_quote": rm.jd_evidence_quote,
                    "resume_evidence_quote": rm.resume_evidence_quote,
                    "score_awarded": rm.score_awarded,
                    "max_score": rm.max_score,
                    "explanation": rm.explanation,
                    "uncertainty_reason": rm.uncertainty_reason,
                })
            supabase.table("ats_requirement_matches").insert(proof_rows).execute()
        except Exception as proof_err:
            logger.warning("[%s] proof row insert failed (non-fatal): %s", user_id[:8], proof_err)

    return eval_id


# ─── Async evaluation coroutine ─────────────────────────────────────────────

async def _evaluate_single_job_async(
    job: dict,
    supabase,
    run_id: str,
    provider: str,
    model_name: str,
    resume_id: str,
    system_prompt: str,
    max_tokens: int,
    temperature: float,
    stats: dict,
    stats_lock: asyncio.Lock,
    semaphore: asyncio.Semaphore,
    user_id: str,
    stop_on_quota_error: bool = False,
    quota_exhausted_flag: list = None,
    response_format: dict | None = None,
) -> None:
    job_id = job["id"]
    raw_response = None

    async with semaphore:
        if quota_exhausted_flag and quota_exhausted_flag[0]:
            return
        try:
            t0 = datetime.now(timezone.utc)
            user_prompt = build_user_prompt(job)
            raw_response = await call_llm_raw_async(
                system_prompt=system_prompt,
                user_prompt=user_prompt,
                provider=provider,
                model=model_name,
                max_tokens=max_tokens,
                temperature=temperature,
                response_format=response_format,
            )
            elapsed = (datetime.now(timezone.utc) - t0).total_seconds()
            logger.info("[%s] [%s | %s] LLM done in %.1fs", user_id[:8], job.get("company_name"), job.get("job_title"), elapsed)

            try:
                parsed_json = extract_json_object(raw_response)
            except (json.JSONDecodeError, ValueError) as e:
                save_failed_evaluation(supabase, job_id, run_id, provider, model_name, raw_response, "invalid_json", str(e), user_id)
                logger.error("[%s] [%s] parse error: %s", user_id[:8], job.get("company_name"), e)
                async with stats_lock:
                    stats["parse_failed"] += 1
                    stats["error"] += 1
                return

            try:
                llm_resp = LLMEvaluationResponse.model_validate(flatten_llm_json(parsed_json))
            except ValidationError as e:
                save_failed_evaluation(supabase, job_id, run_id, provider, model_name, raw_response, "schema_error", str(e), user_id)
                logger.error("[%s] [%s] schema error: %s", user_id[:8], job.get("company_name"), e)
                async with stats_lock:
                    stats["schema_failed"] += 1
                    stats["error"] += 1
                return

            decision_mode = os.getenv("ATS_DECISION_MODE", "practical").lower()
            computed = build_computed_evaluation(llm_resp, mode=decision_mode)
            save_valid_evaluation(supabase, job_id, run_id, provider, model_name, resume_id, raw_response, computed, parsed_json, user_id)

            bucket_key = computed.final_bucket.lower()
            logger.info("[%s] [%s | %s] → %s (score=%s)", user_id[:8], job.get("company_name"), job.get("job_title"), computed.final_bucket, computed.computed_ats_score)
            async with stats_lock:
                stats["evaluated"] += 1
                if bucket_key in stats:
                    stats[bucket_key] += 1
                if ATS_PROOF_LAYER_ENABLED and computed.requirement_matches:
                    stats["proof_rows_inserted"] += len(computed.requirement_matches)

        except Exception as e:
            if stop_on_quota_error and is_quota_error(e):
                if quota_exhausted_flag is not None:
                    quota_exhausted_flag[0] = True
                logger.warning("[%s] [%s] quota error: %s", user_id[:8], job.get("company_name"), e)
            else:
                if raw_response:
                    save_failed_evaluation(supabase, job_id, run_id, provider, model_name, raw_response, "llm_error", str(e), user_id)
                else:
                    supabase.table("jobs").update({"agent_status": "error"}).eq("id", job_id).eq("user_id", user_id).execute()
                logger.error("[%s] [%s] error: %s", user_id[:8], job.get("company_name"), e)
            async with stats_lock:
                stats["error"] += 1


# ─── Stages ─────────────────────────────────────────────────────────────

def run_fetch_stage(config: dict, user_id: str) -> tuple[dict, list]:
    started_at = datetime.now(timezone.utc).isoformat()
    try:
        jobs = fetch_jobs(user_id)
        return _build_stage_result("Fetch", "success", 0, len(jobs), 0, started_at), jobs
    except Exception as e:
        return _build_stage_result("Fetch", "failed", 0, 0, 1, started_at, [str(e)]), []


def run_dedup_stage(config: dict, fetched_jobs: list, user_id: str) -> tuple[dict, list, list]:
    started_at = datetime.now(timezone.utc).isoformat()
    try:
        new_jobs, duplicates = deduplicate(fetched_jobs, user_id)
        return _build_stage_result("Dedup", "success", len(fetched_jobs), len(new_jobs), 0, started_at), new_jobs, duplicates
    except Exception as e:
        return _build_stage_result("Dedup", "failed", len(fetched_jobs), 0, 1, started_at, [str(e)]), [], []


def run_insert_stage(config: dict, new_jobs: list, user_id: str) -> dict:
    started_at = datetime.now(timezone.utc).isoformat()
    try:
        inserted, errors = insert_jobs(new_jobs, user_id)
        status = "success" if errors == 0 else "warning"
        return _build_stage_result("Insert", status, len(new_jobs), inserted, errors, started_at)
    except Exception as e:
        return _build_stage_result("Insert", "failed", len(new_jobs), 0, 1, started_at, [str(e)])


def run_prefilter_stage(config: dict, user_id: str) -> dict:
    started_at = datetime.now(timezone.utc).isoformat()
    try:
        counts = run_prefilter(user_id, reprocess=False)
        return _build_stage_result("Prefilter", "success", 0, counts['pass'] + counts['ambiguous'] + counts['discard'], counts['error'], started_at, errors=[counts])
    except Exception as e:
        return _build_stage_result("Prefilter", "failed", 0, 0, 1, started_at, [str(e)])


def _apply_evaluation_ceilings(
    max_jobs: int,
    max_concurrent: int,
    eval_ceiling: int | None,
    concurrency_ceiling: int | None,
    user_id: str = "",
) -> tuple[int, int]:
    """Clamp max_jobs and max_concurrent to platform ceilings. Returns (clamped_max_jobs, clamped_max_concurrent)."""
    clamped_jobs = max_jobs
    clamped_concurrent = max_concurrent
    if eval_ceiling is not None:
        eval_ceiling = int(eval_ceiling)
        if max_jobs > eval_ceiling:
            logger.warning("[%s] max_jobs_per_run %d exceeds ceiling %d — clamping", user_id[:8], max_jobs, eval_ceiling)
            clamped_jobs = eval_ceiling
    if concurrency_ceiling is not None:
        concurrency_ceiling = int(concurrency_ceiling)
        if max_concurrent > concurrency_ceiling:
            logger.warning("[%s] max_concurrent_evaluations %d exceeds ceiling %d — clamping", user_id[:8], max_concurrent, concurrency_ceiling)
            clamped_concurrent = concurrency_ceiling
    return clamped_jobs, clamped_concurrent


def run_evaluation_stage(config: dict, user_id: str) -> tuple[dict, dict]:
    started_at = datetime.now(timezone.utc).isoformat()
    supabase = get_supabase_client()

    # Reset stale in_progress rows from any previously crashed run for this user.
    supabase.table("jobs").update({"agent_status": "pending"}).eq("user_id", user_id).eq("agent_status", "in_progress").execute()

    resume_resp = supabase.table("resume_versions").select("*").eq("user_id", user_id).eq("is_active", True).limit(1).execute()
    if not resume_resp.data:
        return _build_stage_result("Evaluation", "failed", 0, 0, 1, started_at, ["No active resume found"]), {}
    active_resume = resume_resp.data[0]

    llm_config = config.get("llm", {})
    max_jobs    = llm_config.get("max_jobs_per_run", 5)
    concurrency = llm_config.get("max_concurrent_evaluations", 5)
    max_jobs, concurrency = _apply_evaluation_ceilings(
        max_jobs, concurrency,
        get_platform_config("max_evaluations_ceiling"),
        get_platform_config("max_concurrent_evaluations_ceiling"),
        user_id,
    )

    provider = os.getenv("LLM_PROVIDER", llm_config.get("provider", "openai")).lower()
    model_name = os.getenv("LLM_MODEL", llm_config.get("model", "gpt-4o"))
    max_tokens = int(os.getenv("LLM_MAX_TOKENS", os.getenv("ANTHROPIC_MAX_TOKENS", "12000")))
    temperature = float(os.getenv("LLM_TEMPERATURE", "0"))
    stop_on_quota_error = llm_config.get("stop_on_quota_error", False)

    pending_jobs_resp = (
        supabase.table("v_pending_jobs")
        .select("*")
        .eq("user_id", user_id)
        .order("priority", desc=False)
        .order("date_added", desc=True)
        .limit(max_jobs)
        .execute()
    )
    pending_jobs = pending_jobs_resp.data

    if not pending_jobs:
        return _build_stage_result("Evaluation", "success", 0, 0, 0, started_at), {}

    run_resp = supabase.table("pipeline_runs").insert({
        "run_type": "scheduled",
        "model_name": model_name,
        "resume_id": active_resume["id"],
        "user_id": user_id,
        "status": "started",
        "input_count": len(pending_jobs),
    }).execute()
    run_id = run_resp.data[0]["id"]

    stats = {"qualified": 0, "ambiguous": 0, "disqualified": 0, "error": 0, "evaluated": 0, "parse_failed": 0, "schema_failed": 0, "proof_rows_inserted": 0, "run_id": run_id}
    job_ids = [j["id"] for j in pending_jobs]
    quota_exhausted_flag = [False]
    system_prompt = build_system_prompt(active_resume["resume_text"])

    # Build structured output format for OpenAI-compatible providers.
    # Anthropic and Ollama handle output format differently — skip for those.
    _openai_compatible = {"openai", "openai_compatible", "groq", "deepseek", "qwen", "nvidia"}
    response_format = build_response_format(LLMEvaluationResponse) if provider in _openai_compatible else None

    try:
        supabase.table("jobs").update({"agent_status": "in_progress"}).in_("id", job_ids).eq("user_id", user_id).execute()

        logger.info("[%s] evaluating %d jobs (concurrency=%d)", user_id[:8], len(pending_jobs), concurrency)

        async def _run_batch():
            lock = asyncio.Lock()
            sem = asyncio.Semaphore(concurrency)
            await asyncio.gather(*[
                _evaluate_single_job_async(
                    job=job,
                    supabase=supabase,
                    run_id=run_id,
                    provider=provider,
                    model_name=model_name,
                    resume_id=active_resume["id"],
                    system_prompt=system_prompt,
                    max_tokens=max_tokens,
                    temperature=temperature,
                    stats=stats,
                    stats_lock=lock,
                    semaphore=sem,
                    user_id=user_id,
                    stop_on_quota_error=stop_on_quota_error,
                    quota_exhausted_flag=quota_exhausted_flag,
                    response_format=response_format,
                )
                for job in pending_jobs
            ])

        asyncio.run(_run_batch())

        quota_exhausted = quota_exhausted_flag[0]
        if quota_exhausted:
            quota_error_message = f"LLM provider quota limit reached after {stats['evaluated']} evaluations"
            supabase.table("jobs").update({"agent_status": "pending"}).in_("id", job_ids).eq("user_id", user_id).eq("agent_status", "in_progress").execute()
            supabase.table("pipeline_runs").update({"status": "failed", "error_message": quota_error_message, "evaluated_count": stats["evaluated"], "completed_at": datetime.now(timezone.utc).isoformat()}).eq("id", run_id).execute()
            return _build_stage_result("Evaluation", "warning", len(pending_jobs), stats["evaluated"], stats["error"], started_at, [quota_error_message]), stats
        else:
            supabase.table("pipeline_runs").update({"status": "completed", "evaluated_count": stats["evaluated"], "qualified_count": stats["qualified"], "ambiguous_count": stats["ambiguous"], "disqualified_count": stats["disqualified"], "error_count": stats["error"], "completed_at": datetime.now(timezone.utc).isoformat()}).eq("id", run_id).execute()
            status = "success" if stats["error"] == 0 else "warning"
            return _build_stage_result("Evaluation", status, len(pending_jobs), stats["evaluated"], stats["error"], started_at), stats

    except Exception as e:
        supabase.table("jobs").update({"agent_status": "error"}).in_("id", job_ids).eq("user_id", user_id).eq("agent_status", "in_progress").execute()
        supabase.table("pipeline_runs").update({"status": "failed", "error_message": str(e), "completed_at": datetime.now(timezone.utc).isoformat()}).eq("id", run_id).execute()
        return _build_stage_result("Evaluation", "failed", len(pending_jobs), stats["evaluated"], stats["error"] + 1, started_at, [str(e)]), stats


def run_verification_stage(config: dict, user_id: str) -> dict:
    started_at = datetime.now(timezone.utc).isoformat()
    supabase = get_supabase_client()
    errors = []

    try:
        evals = supabase.table("job_evaluations").select("id, job_id, resume_id").eq("user_id", user_id).eq("is_latest", True).order("evaluated_at", desc=True).limit(5).execute().data
        for eval_row in evals:
            proofs = supabase.table("ats_requirement_matches").select("id, job_id, resume_id").eq("evaluation_id", eval_row["id"]).execute().data
            if not proofs:
                errors.append(f"Valid eval {eval_row['id']} missing proof rows")
            for p in proofs:
                if p["job_id"] != eval_row["job_id"] or p["resume_id"] != eval_row["resume_id"]:
                    errors.append(f"Proof row {p['id']} ID mismatch")

        failed_evals = supabase.table("job_evaluations").select("id").eq("user_id", user_id).like("reasoning_summary", "Failed%").order("evaluated_at", desc=True).limit(10).execute().data
        for fe in failed_evals:
            proofs = supabase.table("ats_requirement_matches").select("id").eq("evaluation_id", fe["id"]).execute().data
            if proofs:
                errors.append(f"Failed eval {fe['id']} has leaked proof rows")

        status = "failed" if errors else "success"
        return _build_stage_result("Verification", status, 0, 0, len(errors), started_at, errors)
    except Exception as e:
        return _build_stage_result("Verification", "failed", 0, 0, 1, started_at, [str(e)])



def validate_user_readiness(user_id: str) -> None:
    """Pre-flight check: ensure the user has config rows and a consented active resume.

    Raises ValueError with a clear message if any prerequisite is missing so the
    pipeline exits before making any Apify calls or DB writes.
    """
    supabase = get_supabase_client()
    errors = []

    # 1. All three pipeline_config rows must exist for this user.
    required_keys = ("apify", "pipeline", "profile")
    existing = {
        row["key"]
        for row in supabase.table("pipeline_config")
        .select("key")
        .eq("user_id", user_id)
        .in_("key", list(required_keys))
        .execute()
        .data
    }
    missing_keys = [k for k in required_keys if k not in existing]
    if missing_keys:
        errors.append(
            f"Missing pipeline_config rows: {missing_keys}. "
            "The user must complete Settings setup before running the pipeline."
        )

    # 2. An active resume with explicit consent must exist.
    resume_resp = (
        supabase.table("resume_versions")
        .select("id, consent_given_at")
        .eq("user_id", user_id)
        .eq("is_active", True)
        .limit(1)
        .execute()
    )
    if not resume_resp.data:
        errors.append(
            "No active resume found. "
            "The user must create and activate a profile before running the pipeline."
        )
    elif resume_resp.data[0].get("consent_given_at") is None:
        errors.append(
            "Active resume has no consent record. "
            "The user must re-activate the profile and confirm AI evaluation consent."
        )

    if errors:
        raise ValueError("User is not ready to run the pipeline:\n  " + "\n  ".join(errors))


def run_full_cycle(config: dict, user_id: str, skip_fetch: bool = False) -> dict:
    logger.info("[%s] === starting JHA pipeline ===", user_id[:8])
    if not os.getenv("SUPABASE_URL") or not os.getenv("SUPABASE_SERVICE_ROLE_KEY"):
        raise ValueError("Error: SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY not set in .env.")

    validate_user_readiness(user_id)

    results = {}
    prefilter_res = {"errors": [], "status": "skipped"}

    if skip_fetch:
        logger.info("[%s] [1-4] skipped (--skip-fetch)", user_id[:8])
        fetch_res = _build_stage_result("Fetch", "skipped")
        dedup_res = _build_stage_result("Dedup", "skipped")
        insert_res = _build_stage_result("Insert", "skipped")
        results["fetch"] = fetch_res
        results["dedup"] = dedup_res
        results["insert"] = insert_res
        results["prefilter"] = prefilter_res
    else:
        logger.info("[%s] [1] fetching jobs", user_id[:8])
        fetch_res, fetched_jobs = run_fetch_stage(config, user_id)
        results["fetch"] = fetch_res
        if fetch_res["status"] == "failed":
            logger.error("[%s] fetch failed: %s", user_id[:8], fetch_res["errors"])
            return results

        logger.info("[%s] [2] deduplicating", user_id[:8])
        dedup_res, new_jobs, duplicates = run_dedup_stage(config, fetched_jobs, user_id)
        results["dedup"] = dedup_res
        if dedup_res["status"] == "failed":
            logger.error("[%s] dedup failed: %s", user_id[:8], dedup_res["errors"])
            return results

        logger.info("[%s] [3] inserting jobs", user_id[:8])
        insert_res = run_insert_stage(config, new_jobs, user_id)
        results["insert"] = insert_res
        if insert_res["status"] == "failed":
            logger.error("[%s] insert failed: %s", user_id[:8], insert_res["errors"])
            return results

        logger.info("[%s] [4] prefiltering", user_id[:8])
        prefilter_res = run_prefilter_stage(config, user_id)
        results["prefilter"] = prefilter_res
        if prefilter_res["status"] == "failed":
            logger.error("[%s] prefilter failed: %s", user_id[:8], prefilter_res["errors"])

    logger.info("[%s] [5] evaluating", user_id[:8])
    eval_res, stats = run_evaluation_stage(config, user_id)
    results["evaluation"] = eval_res
    if eval_res["status"] in ("failed", "warning") and eval_res.get("errors"):
        logger.warning("[%s] evaluation %s: %s", user_id[:8], eval_res["status"], eval_res["errors"])

    logger.info("[%s] [6] verifying proof", user_id[:8])
    ver_res = run_verification_stage(config, user_id)
    results["verification"] = ver_res
    if ver_res["status"] == "failed":
        logger.warning("[%s] verification warnings: %s", user_id[:8], ver_res["errors"])

    logger.info("[%s] [7] exporting CSV", user_id[:8])
    export_config = config.get("exports", {})
    csv_path = None
    if export_config.get("enabled", True):
        out_dir = os.path.expanduser(export_config.get("output_dir", "outputs"))
        if os.path.isabs(out_dir):
            out_path = out_dir
        else:
            out_path = os.path.join(os.path.dirname(__file__), "..", "..", out_dir)
        os.makedirs(out_path, exist_ok=True)
        supabase = get_supabase_client()
        run_id = stats.get("run_id")
        if run_id:
            run_job_ids = [
                row["job_id"]
                for row in supabase.table("job_evaluations")
                .select("job_id")
                .eq("agent_run_id", run_id)
                .execute()
                .data
            ]
            ranked_jobs = (
                supabase.table("v_ranked_jobs")
                .select("*")
                .in_("job_id", run_job_ids)
                .execute()
                .data
            ) if run_job_ids else []
        else:
            ranked_jobs = supabase.table("v_ranked_jobs").select("*").execute().data
        if ranked_jobs:
            csv_path = os.path.join(out_path, f"jha_export_{datetime.now().strftime('%Y%m%d_%H%M%S')}.csv")
            with open(csv_path, "w", newline="", encoding="utf-8") as f:
                writer = csv.DictWriter(f, fieldnames=ranked_jobs[0].keys())
                writer.writeheader()
                for rj in ranked_jobs:
                    row = {k: json.dumps(v) if isinstance(v, (list, dict)) else v for k, v in rj.items()}
                    writer.writerow(row)
            logger.info("[%s] CSV exported to %s", user_id[:8], csv_path)
            
    counts = prefilter_res.get("errors", [{}])[0] if prefilter_res.get("errors") else {}
    if not isinstance(counts, dict):
        counts = {"pass": 0, "ambiguous": 0, "discard": 0}

    logger.info(
        "[%s] === pipeline summary === "
        "fetched=%d duplicates=%d inserted=%d "
        "pf_pass=%d pf_ambiguous=%d pf_discard=%d "
        "evaluated=%d qualified=%d ambiguous=%d disqualified=%d "
        "errors=%d proof_rows=%d parse_fail=%d schema_fail=%d provider_err=%d",
        user_id[:8],
        fetch_res.get("output_count", 0),
        dedup_res.get("input_count", 0) - dedup_res.get("output_count", 0),
        insert_res.get("output_count", 0),
        counts.get("pass", 0), counts.get("ambiguous", 0), counts.get("discard", 0),
        stats.get("evaluated", 0), stats.get("qualified", 0), stats.get("ambiguous", 0),
        stats.get("disqualified", 0), stats.get("error", 0),
        stats.get("proof_rows_inserted", 0), stats.get("parse_failed", 0),
        stats.get("schema_failed", 0),
        stats.get("error", 0) - stats.get("parse_failed", 0) - stats.get("schema_failed", 0),
    )

    return results
