import logging
import os
import httpx

logger = logging.getLogger(__name__)
from urllib.parse import urlparse, urlunparse, urlencode, parse_qs
from dotenv import load_dotenv
from src.config_loader import load_config as _load_db_config
from src.db import get_platform_config

load_dotenv()

APIFY_RUN_SYNC_URL = "https://api.apify.com/v2/acts/{actor_id}/run-sync-get-dataset-items"
MAX_RUNS = 10


def load_config(user_id: str) -> dict:
    return _load_db_config("apify", user_id)


_STRIP_PARAMS = frozenset({
    # Google UTM
    'utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content', 'utm_id',
    # LinkedIn
    'trk', 'trkinfo', 'trkcode', 'currentjobid', 'li_source', 'li_medium',
    # Generic referral / source
    'ref', 'referer', 'referral', 'referralcode', 'src', 'source',
    # Ad click IDs
    'gclid', 'fbclid', 'dclid', 'msclkid',
    # Campaign IDs
    'cid', 'mcid', 'icid', 'trackingid',
})


def _normalize_url(url: str | None) -> str | None:
    if not url:
        return None
    try:
        parsed = urlparse(url)
        netloc = parsed.netloc.lower()
        path = parsed.path.rstrip('/') or '/'
        qs = parse_qs(parsed.query, keep_blank_values=True)
        qs_clean = {k: v for k, v in qs.items() if k.lower() not in _STRIP_PARAMS}
        query = urlencode(sorted(qs_clean.items()), doseq=True)
        return urlunparse((parsed.scheme, netloc, path, '', query, ''))
    except Exception:
        return url


_ATS_PATTERNS = {
    "myworkdayjobs.com": "workday",
    "myworkdaysite.com": "workday",
    "greenhouse.io":     "greenhouse",
    "lever.co":          "lever",
    "ashbyhq.com":       "ashby",
}


def _resolve_ats(source_domain: str | None) -> str | None:
    if not source_domain:
        return None
    for pattern, name in _ATS_PATTERNS.items():
        if pattern in source_domain:
            return name
    return source_domain


def _normalize_location(raw) -> str | None:
    if not raw:
        return None
    # JSON-LD Place object: {'@type': 'Place', 'address': {'addressLocality': ...}}
    if isinstance(raw, dict):
        address = raw.get("address", {})
        locality = address.get("addressLocality") if isinstance(address, dict) else None
        return str(locality) if locality else None
    if isinstance(raw, list):
        parts = [_normalize_location(entry) for entry in raw]
        parts = [p for p in parts if p]
        return ", ".join(parts) or None
    value = str(raw).strip()
    return value or None


def normalize_item(item: dict) -> dict | None:
    listing_link = _normalize_url(item.get("url"))
    if not listing_link:
        return None

    return {
        "job_title":    item.get("title"),
        "company_name": item.get("organization"),
        "listing_link": listing_link,
        "location":     _normalize_location(item.get("locations_raw")),
        "jd":           item.get("description_text"),
        "posted_at":    item.get("date_posted"),
        "job_id":       item.get("id"),
        "source":       item.get("source") or None,
    }


def _resolve_runs(apify_cfg: dict) -> list[dict]:
    """
    Build a list of run_input dicts from config.

    Supports two formats:
      - New format: base + runs[] list (each run merged on top of base)
      - Legacy format: single run_input block (treated as one run)

    Returns at most MAX_RUNS entries.
    """
    base = apify_cfg.get("base", {})
    runs = apify_cfg.get("runs")

    if runs is not None:
        if not isinstance(runs, list):
            raise ValueError("apify.runs must be a list")
        if len(runs) > MAX_RUNS:
            raise ValueError(f"apify.runs has {len(runs)} entries; maximum is {MAX_RUNS}")

        resolved = []
        for run in runs:
            merged = {**base}
            label = run.pop("label", None) if isinstance(run, dict) else None
            if isinstance(run, dict):
                merged.update(run)
            resolved.append((label, merged))
        return resolved

    # Legacy: single run_input block
    run_input = apify_cfg.get("run_input", {})
    return [(None, run_input)]


def _fetch_single_run(
    actor_id: str,
    token: str,
    run_input: dict,
    label: str | None,
    seen_links: set[str],
    user_id: str = "",
) -> tuple[list[dict], int]:
    """
    Execute one Apify run and return (new_jobs, skipped_count).
    new_jobs contains only items whose listing_link is not in seen_links.
    seen_links is updated in-place.
    """
    url = APIFY_RUN_SYNC_URL.format(actor_id=actor_id)
    uid = user_id[:8] if user_id else "?"
    tag = f"[{label}]" if label else "[run]"

    logger.info("[%s] %s starting Apify run — input: %s", uid, tag, run_input.get("ats", "all ATSs"))
    response = httpx.post(
        url,
        json=run_input,
        params={"token": token},
        timeout=300,
    )
    try:
        response.raise_for_status()
    except httpx.HTTPStatusError as exc:
        raise RuntimeError(
            f"Apify run failed with HTTP {exc.response.status_code}"
        ) from None

    raw_items = response.json()
    if isinstance(raw_items, dict):
        raw_items = raw_items.get("items", [])

    new_jobs = []
    skipped = 0
    cross_run_dupes = 0

    for item in raw_items:
        normalized = normalize_item(item)
        if normalized is None:
            skipped += 1
            continue
        link = normalized["listing_link"]
        if link in seen_links:
            cross_run_dupes += 1
            continue
        seen_links.add(link)
        new_jobs.append(normalized)

    logger.info(
        "[%s] %s %d new jobs (%d skipped — no URL, %d cross-run dupes)",
        uid, tag, len(new_jobs), skipped, cross_run_dupes,
    )
    return new_jobs, skipped


def _apply_items_ceiling(runs: list[tuple], ceiling, user_id: str = "") -> None:
    """Clamp each run's 'limit' to the platform ceiling (mutates run_input in-place)."""
    if ceiling is None:
        return
    ceiling = int(ceiling)
    for label, run_input in runs:
        configured = run_input.get("limit")
        if configured is not None and int(configured) > ceiling:
            logger.warning(
                "[%s] [%s] limit %d exceeds platform ceiling %d — clamping",
                user_id[:8], label or "run", configured, ceiling,
            )
            run_input["limit"] = ceiling


def fetch_jobs(user_id: str) -> list[dict]:
    apify_cfg = load_config(user_id)

    token = os.getenv("APIFY_TOKEN")
    if not token:
        raise EnvironmentError("APIFY_TOKEN is not set in environment")

    # actor_id is shared infrastructure — fall back to env var so new users don't need
    # to configure it individually. Per-user apify config is for search parameters only.
    actor_id = apify_cfg.get("actor_id") or os.getenv("APIFY_ACTOR_ID")
    if not actor_id:
        raise RuntimeError(
            "'actor_id' is not set. Add APIFY_ACTOR_ID to .env or set it in the apify pipeline_config row."
        )

    runs = _resolve_runs(apify_cfg)
    logger.info("[%s] fetching across %d Apify run(s)", user_id[:8], len(runs))

    ceiling = get_platform_config("apify_max_items_ceiling", default=None)
    _apply_items_ceiling(runs, ceiling, user_id)

    all_jobs: list[dict] = []
    seen_links: set[str] = set()
    total_skipped = 0

    for label, run_input in runs:
        jobs, skipped = _fetch_single_run(actor_id, token, run_input, label, seen_links, user_id)
        all_jobs.extend(jobs)
        total_skipped += skipped

    logger.info("[%s] total: %d jobs fetched (%d skipped — no listing_link)", user_id[:8], len(all_jobs), total_skipped)
    if not all_jobs:
        logger.warning("[%s] all runs returned 0 usable items", user_id[:8])

    return all_jobs
