"""
Check OpenRouter API key limits and usage.
Only works when LLM_PROVIDER=openai_compatible and OPENAI_COMPATIBLE_BASE_URL points to OpenRouter.
"""

import json
import os
import sys

import requests
from dotenv import load_dotenv

load_dotenv()


def main():
    base_url = os.getenv("OPENAI_COMPATIBLE_BASE_URL", "")
    api_key  = os.getenv("OPENAI_COMPATIBLE_API_KEY", "")

    if "openrouter.ai" not in base_url:
        print("Error: OPENAI_COMPATIBLE_BASE_URL is not pointing to OpenRouter.")
        print(f"  Current value: {base_url or '(not set)'}")
        sys.exit(1)

    if not api_key:
        print("Error: OPENAI_COMPATIBLE_API_KEY is not set in .env")
        sys.exit(1)

    print("=== OpenRouter Key Limits ===")
    print(f"Key: ...{api_key[-6:]}\n")

    response = requests.get(
        url="https://openrouter.ai/api/v1/key",
        headers={"Authorization": f"Bearer {api_key}"},
        timeout=10,
    )

    if response.status_code != 200:
        print(f"Error: API returned {response.status_code}")
        print(response.text)
        sys.exit(1)

    data = response.json().get("data", response.json())

    label           = data.get("label", "—")
    limit           = data.get("limit")
    usage           = data.get("usage", 0)
    limit_remaining = data.get("limit_remaining")
    is_free_tier    = data.get("is_free_tier", False)
    rate_limit      = data.get("rate_limit", {})
    rpm             = rate_limit.get("requests", "—")
    interval        = rate_limit.get("interval", "—")

    print(f"Label            : {label}")
    print(f"Free Tier        : {'Yes' if is_free_tier else 'No'}")
    print(f"Credit Used      : ${usage:.4f}" if isinstance(usage, (int, float)) else f"Credit Used      : {usage}")
    if limit is not None:
        print(f"Credit Limit     : ${limit:.4f}" if isinstance(limit, (int, float)) else f"Credit Limit     : {limit}")
    if limit_remaining is not None:
        print(f"Credit Remaining : ${limit_remaining:.4f}" if isinstance(limit_remaining, (int, float)) else f"Credit Remaining : {limit_remaining}")

    print(f"\nRate Limit       : {rpm} requests / {interval}")

    if isinstance(rpm, int):
        print(f"\nMax safe concurrency for 20 jobs : {min(rpm, 20)} concurrent calls")
        print(f"Estimated time   (sequential)    : {20 * 26}s (~{20 * 26 // 60}m)")
        print(f"Estimated time   ({min(rpm, 10)} concurrent) : {(20 // min(rpm, 10)) * 26}s (~{(20 // min(rpm, 10)) * 26 // 60}m)")

    print("\nFull response:")
    print(json.dumps(data, indent=2))


if __name__ == "__main__":
    main()
