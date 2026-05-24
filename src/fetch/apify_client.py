import os
import yaml
import httpx
from dotenv import load_dotenv

load_dotenv()

APIFY_RUN_SYNC_URL = "https://api.apify.com/v2/acts/{actor_id}/run-sync-get-dataset-items"


def load_config(config_path: str = "config/agent.yaml") -> dict:
    try:
        with open(config_path, "r") as f:
            return yaml.safe_load(f)
    except FileNotFoundError:
        raise FileNotFoundError(f"Config file not found: {config_path}")
    except yaml.YAMLError as e:
        raise ValueError(f"Malformed config file: {config_path}\n{e}")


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
    listing_link = item.get("url")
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
        "source":       _resolve_ats(item.get("source_domain")),
    }


def fetch_jobs(config_path: str = "config/agent.yaml") -> list[dict]:
    config = load_config(config_path)
    apify_cfg = config.get("apify", {})

    token_env = apify_cfg.get("credentials_env", "APIFY_TOKEN")
    token = os.getenv(token_env)
    if not token:
        raise EnvironmentError(f"{token_env} is not set in environment")

    actor_id = apify_cfg.get("actor_id")
    if not actor_id:
        raise ValueError("apify.actor_id is missing in config")

    run_input = apify_cfg.get("run_input", {})
    url = APIFY_RUN_SYNC_URL.format(actor_id=actor_id)

    response = httpx.post(
        url,
        json=run_input,
        params={"token": token},
        timeout=300,
    )
    response.raise_for_status()

    raw_items = response.json()
    # endpoint returns either a list directly or {"items": [...]}
    if isinstance(raw_items, dict):
        raw_items = raw_items.get("items", [])

    jobs = []
    skipped = 0
    for item in raw_items:
        normalized = normalize_item(item)
        if normalized is None:
            skipped += 1
        else:
            jobs.append(normalized)

    print(f"Fetched {len(jobs)} jobs from Apify ({skipped} skipped — no listing_link)")
    if not jobs:
        print("WARNING: Actor returned 0 usable items")

    return jobs
