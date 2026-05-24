import pytest
from src.pipeline.deduplicator import deduplicate

pytestmark = pytest.mark.integration

DUMMY_LINK = "https://test.myworkdayjobs.com/test/dedup-pytest-job"


@pytest.fixture(autouse=True)
def cleanup(supabase_client):
    supabase_client.table("jobs").delete().eq("listing_link", DUMMY_LINK).execute()
    yield
    supabase_client.table("jobs").delete().eq("listing_link", DUMMY_LINK).execute()


@pytest.fixture
def initial_seen_count(supabase_client):
    supabase_client.table("jobs").insert({
        "company_name": "Test Corp",
        "job_title": "Dedup Test Engineer",
        "listing_link": DUMMY_LINK,
    }).execute()
    row = supabase_client.table("jobs").select("seen_count").eq("listing_link", DUMMY_LINK).execute()
    return row.data[0]["seen_count"]


def test_splits_new_and_duplicate(supabase_client, initial_seen_count):
    batch = [
        {"listing_link": DUMMY_LINK,                                     "job_title": "Dedup Test Engineer", "company_name": "Test Corp"},
        {"listing_link": "https://new.myworkdayjobs.com/test/brand-new", "job_title": "New Job",            "company_name": "New Corp"},
    ]
    new_jobs, duplicates = deduplicate(batch)
    assert len(new_jobs) == 1
    assert len(duplicates) == 1
    assert new_jobs[0]["listing_link"] != DUMMY_LINK


def test_seen_count_increments(supabase_client, initial_seen_count):
    batch = [{"listing_link": DUMMY_LINK, "job_title": "Dedup Test Engineer", "company_name": "Test Corp"}]
    deduplicate(batch)
    updated = supabase_client.table("jobs").select("seen_count").eq("listing_link", DUMMY_LINK).execute()
    assert updated.data[0]["seen_count"] == initial_seen_count + 1
