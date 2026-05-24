import pytest
from src.pipeline.inserter import insert_jobs
from src.pipeline.html_stripper import looks_like_html

pytestmark = pytest.mark.integration

DUMMY_LINK = "https://test.myworkdayjobs.com/test/inserter-pytest-job"

SAMPLE_JOB = {
    "company_name": "Pytest Corp",
    "job_title":    "Test Engineer",
    "listing_link": DUMMY_LINK,
    "jd":           "<p>We need a <b>Python</b> developer with AWS experience.</p>",
    "location":     None,
    "source":       "workday",
    "posted_at":    None,
    "job_id":       "pytest-insert-001",
}


@pytest.fixture(autouse=True)
def cleanup(supabase_client):
    supabase_client.table("jobs").delete().eq("listing_link", DUMMY_LINK).execute()
    yield
    supabase_client.table("jobs").delete().eq("listing_link", DUMMY_LINK).execute()


def test_insert_returns_correct_counts():
    inserted, errors = insert_jobs([SAMPLE_JOB])
    assert inserted == 1
    assert errors == 0


def test_insert_sets_initial_pipeline_status(supabase_client):
    insert_jobs([SAMPLE_JOB])
    row = supabase_client.table("jobs").select("prefilter_decision, agent_status").eq("listing_link", DUMMY_LINK).execute()
    assert row.data[0]["prefilter_decision"] == "not_run"
    assert row.data[0]["agent_status"] == "not_ready"


def test_insert_strips_html_from_jd(supabase_client):
    insert_jobs([SAMPLE_JOB])
    row = supabase_client.table("jobs").select("jd").eq("listing_link", DUMMY_LINK).execute()
    jd = row.data[0]["jd"]
    assert not looks_like_html(jd)
    assert "Python" in jd


def test_insert_empty_list_is_noop():
    inserted, errors = insert_jobs([])
    assert inserted == 0
    assert errors == 0
