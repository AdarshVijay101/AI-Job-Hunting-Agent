import os
import sys
from dotenv import load_dotenv

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
from src.db import get_supabase_client

def main():
    # 1. Load .env using python-dotenv
    load_dotenv()

    # Preflight check for env variables
    if not os.getenv("SUPABASE_URL") or not os.getenv("SUPABASE_SERVICE_ROLE_KEY"):
        print("Error: SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY not set in .env.")
        sys.exit(1)

    resume_path = os.path.join(os.path.dirname(__file__), "..", "local_resume.txt")

    # 3. Read resume text from local_resume.txt
    if not os.path.exists(resume_path):
        print(f"Error: {resume_path} is missing. Please create it and paste your resume text.")
        sys.exit(1)

    with open(resume_path, "r", encoding="utf-8") as f:
        resume_text = f.read().strip()

    if not resume_text:
        print("Error: local_resume.txt is empty.")
        sys.exit(1)

    # 2. Use get_supabase_client
    supabase = get_supabase_client()

    print("Disabling all currently active resumes...")
    # 5. Update all existing rows to is_active = false
    # Supabase requires at least one filter for updates, so we target is_active=True
    supabase.table("resume_versions").update({"is_active": False}).eq("is_active", True).execute()

    print("Inserting new active resume...")
    # 6. Insert one new active row
    new_resume = {
        "resume_name": "Adarsh Active Resume",
        "target_role": "Software Engineer / Data Engineer / AI Engineer",
        "resume_text": resume_text,
        "is_active": True
    }

    try:
        supabase.table("resume_versions").insert(new_resume).execute()
    except Exception as e:
        print(f"Error inserting new resume: {e}")
        sys.exit(1)

    # 7. Query resume_versions where is_active = true and print
    resp = supabase.table("resume_versions").select("*").eq("is_active", True).execute()
    active_resumes = resp.data

    if not active_resumes:
        print("Error: Failed to fetch the newly inserted active resume.")
        sys.exit(1)

    inserted = active_resumes[0]
    print("\n--- Seed Successful ---")
    print(f"Row ID    : {inserted.get('id')}")
    print(f"Name      : {inserted.get('resume_name')}")
    print(f"Role      : {inserted.get('target_role')}")
    print(f"Length    : {len(inserted.get('resume_text', ''))} characters")

if __name__ == "__main__":
    main()
