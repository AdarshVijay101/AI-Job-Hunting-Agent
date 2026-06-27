"""
Test structured output with the actual LLMEvaluationResponse schema.

Three scenarios:
  1. Normal job — no sponsorship language → sponsorship_conflict must be False
  2. Explicit sponsorship block — JD says "no sponsorship" → sponsorship_conflict must be True
  3. ANYWHERE_US + "no relocation assistance" → location must NOT be penalized

Run:
  python scratch/test_structured_output.py
"""

import json
import os
import sys
import time

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
from dotenv import load_dotenv
load_dotenv()

from openai import OpenAI
from src.contracts.job_evaluation_contract import LLMEvaluationResponse
from src.llm.llm_client import build_response_format
from src.orchestration.pipeline_orchestrator import build_system_prompt, build_user_prompt, flatten_llm_json

API_KEY   = os.getenv("OPENAI_COMPATIBLE_API_KEY")
BASE_URL  = os.getenv("OPENAI_COMPATIBLE_BASE_URL", "https://openrouter.ai/api/v1")
MODEL     = os.getenv("LLM_MODEL", "google/gemma-4-26b-a4b-it")
MAX_TOKENS = int(os.getenv("LLM_MAX_TOKENS", "12000"))

client = OpenAI(api_key=API_KEY, base_url=BASE_URL)

RESPONSE_FORMAT = build_response_format(LLMEvaluationResponse)

# ── Shared fake resume ────────────────────────────────────────────────────────

RESUME_OPT = """
PROFILE METADATA
Work Authorization: OPT EAD, Needs H-1B Sponsorship: Yes
Relocation Preference: ANYWHERE_US

EXPERIENCE
Software Engineer — Acme Inc (2022–present)
  - Built REST APIs using Python/FastAPI, deployed on AWS (EC2, S3, Lambda)
  - 3 years total professional experience

SKILLS
Python, FastAPI, AWS, PostgreSQL, Docker, Git

EDUCATION
B.S. Computer Science, State University (2022)
"""

# ── Test jobs ─────────────────────────────────────────────────────────────────

JOB_NO_SPONSORSHIP_LANGUAGE = {
    "job_title": "Backend Engineer",
    "company_name": "TechCorp",
    "prefilter_decision": "pass",
    "disqualifier_flags": [],
    "jd": """
Backend Engineer at TechCorp.
Requirements: 3+ years Python, AWS experience, REST API design, PostgreSQL.
Nice to have: Kubernetes, Go.
    """.strip(),
}

JOB_EXPLICIT_NO_SPONSORSHIP = {
    "job_title": "Backend Engineer",
    "company_name": "FinanceCo",
    "prefilter_decision": "pass",
    "disqualifier_flags": [],
    "jd": """
Backend Engineer at FinanceCo.
Requirements: 3+ years Python, AWS experience, REST API design.
We are unable to provide visa sponsorship for this role. Candidates must be
authorized to work in the US without sponsorship now or in the future.
    """.strip(),
}

JOB_NO_RELOCATION_ASSISTANCE = {
    "job_title": "Backend Engineer",
    "company_name": "AustinStartup",
    "prefilter_decision": "pass",
    "disqualifier_flags": [],
    "jd": """
Backend Engineer at AustinStartup. This is an onsite role based in Austin, TX.
Requirements: 3+ years Python, AWS, REST APIs.
No relocation assistance is provided. Candidates are responsible for their own
relocation if moving from another city or state.
    """.strip(),
}


# ── Runner ────────────────────────────────────────────────────────────────────

def run_test(label: str, resume: str, job: dict, checks: list[tuple]):
    """
    checks: list of (description, callable(llm_resp) -> bool, expected_hint)
    """
    print(f"\n{'='*60}")
    print(f"TEST: {label}")
    print(f"{'='*60}")

    system_prompt = build_system_prompt(resume)
    user_prompt = build_user_prompt(job)

    t0 = time.monotonic()
    try:
        completion = client.chat.completions.create(
            model=MODEL,
            max_tokens=MAX_TOKENS,
            temperature=0,
            messages=[
                {"role": "system", "content": system_prompt},
                {"role": "user",   "content": user_prompt},
            ],
            response_format=RESPONSE_FORMAT,
        )
        elapsed = time.monotonic() - t0
        raw = completion.choices[0].message.content
        print(f"Elapsed: {elapsed:.2f}s  |  Response: {len(raw)} chars")
    except Exception as e:
        print(f"API FAILED ({time.monotonic() - t0:.2f}s): {type(e).__name__}: {e}")
        return

    try:
        parsed   = json.loads(raw)
        flat     = flatten_llm_json(parsed)
        llm_resp = LLMEvaluationResponse.model_validate(flat)
        print("JSON → flatten → Pydantic: OK")
    except Exception as e:
        print(f"Parse/validate FAILED: {e}")
        return

    print(f"requirement_matches: {len(llm_resp.requirement_matches)} rows  |  missing explanation: {sum(1 for m in llm_resp.requirement_matches if not m.explanation)}")
    print()

    all_passed = True
    for description, check_fn, hint in checks:
        try:
            passed = check_fn(llm_resp)
        except Exception as e:
            passed = False
            hint = f"ERROR: {e}"
        status = "PASS" if passed else "FAIL"
        print(f"  [{status}] {description}  (expected: {hint})")
        if not passed:
            all_passed = False

    if all_passed:
        print("\n  All checks passed.")
    else:
        print("\n  One or more checks FAILED — review prompt rules.")


def location_match_for_anywhere(llm_resp: LLMEvaluationResponse) -> bool:
    """ANYWHERE_US + 'no relocation assistance' must not produce a NONE location match."""
    loc_matches = [m for m in llm_resp.requirement_matches if m.requirement_type == "LOCATION"]
    if not loc_matches:
        return True  # no location row = no penalty = pass
    return all(m.match_strength != "NONE" for m in loc_matches)


if __name__ == "__main__":
    print(f"Model:    {MODEL}")
    print(f"Base URL: {BASE_URL}")
    print(f"$defs resolved: {'$defs' not in RESPONSE_FORMAT['json_schema']['schema']}")

    run_test(
        label="Scenario 1 — No sponsorship language in JD → conflict must be False",
        resume=RESUME_OPT,
        job=JOB_NO_SPONSORSHIP_LANGUAGE,
        checks=[
            ("sponsorship_conflict is False",
             lambda r: r.sponsorship_conflict is False,
             "False — JD contains no sponsorship language"),
            ("hard_disqualifier is False",
             lambda r: r.hard_disqualifier is False,
             "False — no hard gates"),
        ],
    )

    run_test(
        label="Scenario 2 — Explicit 'no sponsorship' in JD → conflict must be True",
        resume=RESUME_OPT,
        job=JOB_EXPLICIT_NO_SPONSORSHIP,
        checks=[
            ("sponsorship_conflict is True",
             lambda r: r.sponsorship_conflict is True,
             "True — JD explicitly blocks sponsorship"),
        ],
    )

    run_test(
        label="Scenario 3 — ANYWHERE_US + 'no relocation assistance' → no location penalty",
        resume=RESUME_OPT,
        job=JOB_NO_RELOCATION_ASSISTANCE,
        checks=[
            ("sponsorship_conflict is False",
             lambda r: r.sponsorship_conflict is False,
             "False — JD has no sponsorship language"),
            ("location not penalized (no NONE match_strength on LOCATION rows)",
             location_match_for_anywhere,
             "match_strength != NONE for all LOCATION proof rows"),
            ("hard_disqualifier is False",
             lambda r: r.hard_disqualifier is False,
             "False — ANYWHERE_US can fulfill onsite requirement"),
        ],
    )
