import pytest

pytestmark = pytest.mark.integration


def test_jobs_table_accessible(supabase_client):
    result = supabase_client.table("jobs").select("id").limit(1).execute()
    assert result.data is not None


def test_resume_versions_accessible(supabase_client):
    result = supabase_client.table("resume_versions").select("id").limit(1).execute()
    assert result.data is not None


def test_pending_jobs_view_accessible(supabase_client):
    result = supabase_client.from_("v_openclaw_pending_jobs").select("id").limit(1).execute()
    assert result.data is not None
