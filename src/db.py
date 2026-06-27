import os
from supabase import create_client, Client
from dotenv import load_dotenv

load_dotenv()


def get_supabase_client() -> Client:
    url = os.getenv("SUPABASE_URL")
    key = os.getenv("SUPABASE_SERVICE_ROLE_KEY")
    if not url or not key:
        raise EnvironmentError("SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY not set in .env")
    return create_client(url, key)


def get_platform_config(key: str, default=None):
    """Read a platform-level control from platform_config. Returns default if the key is absent."""
    client = get_supabase_client()
    resp = (
        client.table("platform_config")
        .select("value")
        .eq("key", key)
        .maybe_single()
        .execute()
    )
    if not resp.data:
        return default
    return resp.data["value"]
