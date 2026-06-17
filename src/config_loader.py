from src.db import get_supabase_client


def load_config(key: str) -> dict:
    """Load a config section from the pipeline_config table."""
    client = get_supabase_client()
    resp = client.table("pipeline_config").select("value").eq("key", key).single().execute()
    if not resp.data:
        raise RuntimeError(f"Config key '{key}' not found in pipeline_config table. Run the migration first.")
    return resp.data["value"]
