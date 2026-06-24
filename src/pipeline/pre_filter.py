import logging
import yaml
from src.db import get_supabase_client

logger = logging.getLogger(__name__)


def _load_yaml(path: str) -> dict:
    with open(path, "r") as f:
        return yaml.safe_load(f)


def _matches_any(jd: str, phrases: list[str]) -> str | None:
    jd_lower = jd.lower()
    for phrase in phrases:
        if phrase.lower() in jd_lower:
            return phrase
    return None


def apply_prefilter(job: dict, profile: dict, phrases: dict) -> dict:
    jd = job.get("jd") or ""
    eligibility = profile.get("eligibility", {})

    result = {
        "prefilter_decision": "pass",
        "agent_status":       "pending",
        "final_bucket":       None,
        "prefilter_reasons":  [],
        "disqualifier_flags": [],
    }

    def discard(reason_code: str, matched_phrase: str):
        result["prefilter_decision"] = "discard"
        result["agent_status"]       = "skipped"
        result["final_bucket"]       = "DISQUALIFIED"
        result["prefilter_reasons"].append({
            "reason_code": reason_code,
            "reason_text": f"Matched phrase: '{matched_phrase}'",
        })

    def flag_ambiguous(reason_code: str, matched_phrase: str):
        result["prefilter_decision"] = "ambiguous"
        result["disqualifier_flags"].append({
            "reason_code": reason_code,
            "reason_text": f"Conditional phrase forwarded to agent: '{matched_phrase}'",
        })

    # FR-10: Sponsorship
    if eligibility.get("sponsorship_needed"):
        match = _matches_any(jd, phrases.get("sponsorship_deny", []))
        if match:
            discard("SPONSORSHIP_NOT_OFFERED", match)
            return result

    # FR-11: ITAR
    if not eligibility.get("itar_eligible", True):
        match = _matches_any(jd, phrases.get("itar_restricted", []))
        if match:
            discard("ITAR_RESTRICTION", match)
            return result

    # FR-12: Active clearance
    if not eligibility.get("clearance_current", True):
        match = _matches_any(jd, phrases.get("active_clearance_required", []))
        if match:
            discard("ACTIVE_CLEARANCE_REQUIRED", match)
            return result

        if eligibility.get("clearance_eligible"):
            match = _matches_any(jd, phrases.get("clearance_conditional", []))
            if match:
                flag_ambiguous("ACTIVE_CLEARANCE_REQUIRED", match)

    return result


def run_prefilter(
    user_id: str,
    phrases_path: str = "config/phrase_lists.yaml",
    reprocess: bool = False,
) -> dict:
    from src.config_loader import load_config
    profile = load_config("profile", user_id)
    phrases = _load_yaml(phrases_path)
    client  = get_supabase_client()

    query = client.table("jobs").select("id, jd").eq("user_id", user_id)
    if not reprocess:
        query = query.eq("prefilter_decision", "not_run")

    jobs = query.execute().data
    if not jobs:
        logger.info("[%s] pre-filter: no pending jobs", user_id[:8])
        return {"pass": 0, "ambiguous": 0, "discard": 0, "error": 0}

    if reprocess:
        logger.info("[%s] pre-filter: reprocessing %d jobs", user_id[:8], len(jobs))

    counts = {"pass": 0, "ambiguous": 0, "discard": 0, "error": 0}

    for job in jobs:
        try:
            decision = apply_prefilter(job, profile, phrases)
            update = {
                "prefilter_decision": decision["prefilter_decision"],
                "agent_status":       decision["agent_status"],
                "prefilter_reasons":  decision["prefilter_reasons"],
                "disqualifier_flags": decision["disqualifier_flags"],
            }
            if decision["final_bucket"]:
                update["final_bucket"] = decision["final_bucket"]

            client.table("jobs").update(update).eq("id", job["id"]).eq("user_id", user_id).execute()
            counts[decision["prefilter_decision"]] += 1

        except Exception as e:
            logger.error("[%s] pre-filter error on job %s: %s", user_id[:8], job.get("id"), e)
            client.table("jobs").update({"prefilter_decision": "error"}).eq("id", job["id"]).eq("user_id", user_id).execute()
            counts["error"] += 1

    logger.info(
        "[%s] pre-filter: %d pass, %d ambiguous, %d discard, %d error",
        user_id[:8], counts["pass"], counts["ambiguous"], counts["discard"], counts["error"],
    )
    return counts
