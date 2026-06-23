from src.db import get_supabase_client


def load_config(key: str, user_id: str) -> dict:
    """Load a config section from the pipeline_config table scoped to user_id."""
    client = get_supabase_client()
    resp = (
        client.table("pipeline_config")
        .select("value")
        .eq("key", key)
        .eq("user_id", user_id)
        .single()
        .execute()
    )
    if not resp.data:
        raise RuntimeError(
            f"Config key '{key}' not found in pipeline_config for user {user_id}. "
            "Run the migration and seed the config rows first."
        )
    return resp.data["value"]
