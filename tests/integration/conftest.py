import pytest
from src.db import get_supabase_client


@pytest.fixture(scope="session")
def supabase_client():
    return get_supabase_client()
