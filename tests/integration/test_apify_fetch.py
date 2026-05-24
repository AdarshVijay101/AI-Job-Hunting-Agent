import pytest
from src.fetch.apify_client import fetch_jobs
from src.pipeline.html_stripper import looks_like_html

pytestmark = pytest.mark.integration

REQUIRED_FIELDS = ["job_title", "company_name", "listing_link"]


@pytest.fixture(scope="module")
def fetched_jobs():
    return fetch_jobs()


def test_fetch_returns_jobs(fetched_jobs):
    assert len(fetched_jobs) > 0, "No jobs returned — check actor config or Apify run logs"


def test_required_fields_present(fetched_jobs):
    for field in REQUIRED_FIELDS:
        missing = [j for j in fetched_jobs if not j.get(field)]
        assert len(missing) == 0, f"'{field}' missing on {len(missing)} jobs"


def test_no_html_in_jd(fetched_jobs):
    html_jobs = [j for j in fetched_jobs if looks_like_html(j.get("jd") or "")]
    assert len(html_jobs) == 0, f"{len(html_jobs)} jobs still have HTML in jd"
