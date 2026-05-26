import os
import sys
import yaml
import json
import csv
import subprocess
from datetime import datetime, timezone
from dotenv import load_dotenv
from pydantic import BaseModel, Field, ValidationError
from typing import List, Optional

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
from src.db import get_supabase_client

load_dotenv()

CONFIG_PATH = os.path.join(os.path.dirname(__file__), "..", "config", "openclaw.yaml")

class EvaluationResult(BaseModel):
    ats_score: float = Field(..., ge=0, le=100)
    decision: str = Field(..., description="QUALIFIED, AMBIGUOUS, or DISQUALIFIED")
    confidence: float = Field(..., ge=0, le=100)
    tech_stack_score: float = Field(..., ge=0, le=100)
    seniority_score: float = Field(..., ge=0, le=100)
    domain_score: float = Field(..., ge=0, le=100)
    clearance_score: float = Field(..., ge=0, le=100)
    overall_fit_score: float = Field(..., ge=0, le=100)
    matched_required_skills: List[str]
    missing_required_skills: List[str]
    matched_preferred_skills: List[str]
    missing_preferred_skills: List[str]
    hard_gate_found: bool
    hard_gate_phrase: Optional[str] = None
    risk_flags: List[str]
    disqualification_reasons: List[str]
    reasoning_summary: str
    recommendation: str
    top_strengths: List[str]
    top_gaps: List[str]

def load_config():
    if not os.path.exists(CONFIG_PATH):
        raise FileNotFoundError(f"Config file not found at {CONFIG_PATH}")
    with open(CONFIG_PATH, "r") as f:
        return yaml.safe_load(f)

def run_pipeline(config):
    cmd = config.get("pipeline_command", "python scripts/run_pipeline.py")
    print(f"[*] Running pipeline command: {cmd}")
    subprocess.run(cmd, shell=True, check=True)

def normalize_decision(eval_res: EvaluationResult, fit_threshold: float) -> str:
    raw_decision = eval_res.decision.upper()
    if raw_decision not in ["QUALIFIED", "AMBIGUOUS", "DISQUALIFIED"]:
        raw_decision = "AMBIGUOUS"
        
    if eval_res.hard_gate_found:
        return "DISQUALIFIED"
    elif eval_res.ats_score < fit_threshold:
        if "LOW_FIT_SCORE" not in eval_res.disqualification_reasons:
            eval_res.disqualification_reasons.append("LOW_FIT_SCORE")
        return "DISQUALIFIED"
    
    return raw_decision

def _evaluate_openai(job: dict, resume_text: str, model: str, system_prompt: str, user_prompt: str) -> EvaluationResult:
    try:
        import openai
        from openai import OpenAI
    except ImportError:
        print("Error: openai package is not installed. Please install it.")
        sys.exit(1)
        
    client = OpenAI(api_key=os.getenv("OPENAI_API_KEY"))
    try:
        completion = client.beta.chat.completions.parse(
            model=model,
            messages=[
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": user_prompt}
            ],
            response_format=EvaluationResult,
        )
        return completion.choices[0].message.parsed
    except openai.NotFoundError:
        print(f"Error: OpenAI model '{model}' not found or you do not have access. Please update llm.model in config.")
        sys.exit(1)

def _evaluate_anthropic(job: dict, resume_text: str, model: str, system_prompt: str, user_prompt: str) -> EvaluationResult:
    try:
        import anthropic
        from anthropic import Anthropic
    except ImportError:
        print("Error: anthropic package is not installed. Please install it.")
        sys.exit(1)

    client = Anthropic(api_key=os.getenv("ANTHROPIC_API_KEY"))
    
    anthropic_system = system_prompt + f"\n\nCRITICAL: You must output ONLY a valid raw JSON object that strictly matches the following JSON schema. Do not include markdown formatting like ```json or any conversational text.\n\nSchema:\n{json.dumps(EvaluationResult.model_json_schema(), indent=2)}"
    
    try:
        response = client.messages.create(
            model=model,
            max_tokens=2048,
            system=anthropic_system,
            messages=[
                {"role": "user", "content": user_prompt}
            ]
        )
        response_text = response.content[0].text
        
        # In case Claude wraps the JSON in markdown code blocks despite instructions
        if response_text.startswith("```json"):
            response_text = response_text[7:]
        if response_text.startswith("```"):
            response_text = response_text[3:]
        if response_text.endswith("```"):
            response_text = response_text[:-3]
            
        parsed_json = json.loads(response_text.strip())
        return EvaluationResult.model_validate(parsed_json)
    except anthropic.NotFoundError:
        print(f"Error: Anthropic model '{model}' not found or you do not have access. Please update llm.model in config.")
        sys.exit(1)
    except (json.JSONDecodeError, ValidationError) as e:
        raise ValueError(f"Failed to parse Anthropic JSON into EvaluationResult: {e}")

def evaluate_job(job: dict, resume_text: str, provider: str, model: str) -> EvaluationResult:
    system_prompt = f"""You are an expert technical recruiter and hiring manager. Your task is to evaluate the given Job Description against the provided Candidate Resume.
Evaluate the candidate thoroughly following this project rubric:
- Conduct implicit disqualifier detection (identify clear reasons why the candidate is unqualified).
- Score 0-100 on five dimensions: tech_stack_score, seniority_score, domain_score, clearance_score, overall_fit_score.
- Pay attention to any disqualifier flags provided by the pre-filter, using them to inform your scoring and risk flags.
- Provide a decision (QUALIFIED, AMBIGUOUS, or DISQUALIFIED) based on the threshold-aware routing and your confidence.
- Output reason codes and structured scores matching the requested schema.

Candidate Resume:
{resume_text}
"""
    user_prompt = f"""Job Title: {job.get('job_title')}
Company: {job.get('company_name')}
Pre-filter Decision: {job.get('prefilter_decision')}
Disqualifier Flags: {job.get('disqualifier_flags')}

Job Description:
{job.get('jd')}
"""

    if provider.lower() == "openai":
        return _evaluate_openai(job, resume_text, model, system_prompt, user_prompt)
    elif provider.lower() == "anthropic":
        return _evaluate_anthropic(job, resume_text, model, system_prompt, user_prompt)
    else:
        print(f"Error: Unsupported provider '{provider}'. Must be 'openai' or 'anthropic'.")
        sys.exit(1)

def is_quota_error(e: Exception) -> bool:
    err_str = str(e).lower()
    if "quota" in err_str or "billing" in err_str or "rate limit" in err_str or "overloaded" in err_str:
        return True
        
    try:
        import openai
        if isinstance(e, openai.RateLimitError):
            return True
        if hasattr(e, "status_code") and e.status_code in [402, 429, 529]:
            return True
    except ImportError:
        pass
        
    try:
        import anthropic
        if isinstance(e, anthropic.RateLimitError):
            return True
        if hasattr(e, "status_code") and e.status_code in [402, 429, 529]:
            return True
    except ImportError:
        pass
        
    return False

def main():
    print("=== Starting OpenClaw Cycle ===")
    
    # Pre-flight check
    if not os.getenv("SUPABASE_URL") or not os.getenv("SUPABASE_SERVICE_ROLE_KEY"):
        print("Error: SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY not set in .env.")
        sys.exit(1)
        
    config = load_config()

    # 1. Run pipeline
    try:
        run_pipeline(config)
    except subprocess.CalledProcessError as e:
        print(f"Error: Pipeline command failed with exit code {e.returncode}.")
        sys.exit(1)

    # 2. Setup DB client
    supabase = get_supabase_client()
    
    # 3. Query active resume
    resume_resp = supabase.table("resume_versions").select("*").eq("is_active", True).limit(1).execute()
    if not resume_resp.data:
        print("No active resume found. Aborting OpenClaw evaluation cycle.")
        sys.exit(1)
    active_resume = resume_resp.data[0]
    
    # 4. Get pending jobs
    llm_config = config.get("llm", {})
    max_jobs = llm_config.get("max_jobs_per_run", 5)
    provider = llm_config.get("provider", "openai").lower()
    model_name = llm_config.get("model", "gpt-4o")
    stop_on_quota_error = llm_config.get("stop_on_quota_error", False)
    
    pending_jobs_resp = supabase.table("v_openclaw_pending_jobs").select("*").limit(max_jobs).execute()
    pending_jobs = pending_jobs_resp.data
    
    if not pending_jobs:
        print("No pending jobs found. Cycle complete.")
        sys.exit(0)
        
    # Preflight check for provider APIs
    if provider == "openai" and not os.getenv("OPENAI_API_KEY"):
        print("Error: OPENAI_API_KEY not set in .env. Cannot evaluate jobs.")
        sys.exit(1)
    elif provider == "anthropic" and not os.getenv("ANTHROPIC_API_KEY"):
        print("Error: ANTHROPIC_API_KEY not set in .env. Cannot evaluate jobs.")
        sys.exit(1)
    elif provider not in ["openai", "anthropic"]:
        print(f"Error: Unsupported provider '{provider}'. Please update config/openclaw.yaml.")
        sys.exit(1)
    
    print(f"[*] Found {len(pending_jobs)} pending jobs to process using {provider} ({model_name}).")
    
    # 5. Create run tracking record
    run_resp = supabase.table("openclaw_agent_runs").insert({
        "run_type": "scheduled",
        "model_name": model_name,
        "resume_id": active_resume["id"],
        "status": "started",
        "input_count": len(pending_jobs)
    }).execute()
    run_id = run_resp.data[0]["id"]
    
    stats = {"qualified": 0, "ambiguous": 0, "disqualified": 0, "error": 0, "evaluated": 0}
    job_ids = [j["id"] for j in pending_jobs]
    
    quota_exhausted = False
    quota_error_message = ""
    
    try:
        # Update all selected to in_progress
        if job_ids:
            supabase.table("jobs").update({"agent_status": "in_progress"}).in_("id", job_ids).execute()
        
        batch_size = llm_config.get("batch_size", 5)
        fit_threshold = llm_config.get("fit_threshold", 70)
        
        for i in range(0, len(pending_jobs), batch_size):
            if quota_exhausted:
                break
                
            batch = pending_jobs[i:i+batch_size]
            for job in batch:
                print(f"  Evaluating job {job['id']} - {job.get('company_name')} - {job.get('job_title')}...")
                try:
                    eval_res = evaluate_job(job, active_resume["resume_text"], provider, model_name)
                    
                    # 4. Normalize and enforce threshold decision before inserting
                    final_decision = normalize_decision(eval_res, fit_threshold)
                    eval_res.decision = final_decision
                    
                    # set old evaluations is_latest to false
                    supabase.table("job_evaluations").update({"is_latest": False}).eq("job_id", job["id"]).execute()
                    
                    # insert new evaluation
                    eval_data = eval_res.model_dump()
                    eval_data["job_id"] = job["id"]
                    eval_data["resume_id"] = active_resume["id"]
                    eval_data["agent_run_id"] = run_id
                    eval_data["model_name"] = model_name
                    eval_data["is_latest"] = True
                    
                    now_iso = datetime.now(timezone.utc).isoformat()
                    eval_data["evaluated_at"] = now_iso
                    
                    supabase.table("job_evaluations").insert(eval_data).execute()
                    
                    # update job
                    supabase.table("jobs").update({
                        "latest_ats_score": eval_res.ats_score,
                        "final_bucket": final_decision,
                        "latest_evaluated_at": now_iso,
                        "agent_status": "evaluated"
                    }).eq("id", job["id"]).execute()
                    
                    stats["evaluated"] += 1
                    if final_decision == "QUALIFIED":
                        stats["qualified"] += 1
                    elif final_decision == "AMBIGUOUS":
                        stats["ambiguous"] += 1
                    else:
                        stats["disqualified"] += 1
                        
                except Exception as e:
                    if stop_on_quota_error and is_quota_error(e):
                        print(f"  [!] Quota/Rate Limit Error encountered: {e}")
                        quota_exhausted = True
                        quota_error_message = f"LLM provider quota/rate/billing limit reached after {stats['evaluated']} successful evaluations"
                        break
                    else:
                        print(f"  [!] Error evaluating job {job['id']}: {e}")
                        supabase.table("jobs").update({"agent_status": "error"}).eq("id", job["id"]).execute()
                        stats["error"] += 1

        if quota_exhausted:
            if job_ids:
                supabase.table("jobs").update({"agent_status": "pending"}).in_("id", job_ids).eq("agent_status", "in_progress").execute()
            supabase.table("openclaw_agent_runs").update({
                "status": "failed",
                "error_message": quota_error_message,
                "evaluated_count": stats["evaluated"],
                "completed_at": datetime.now(timezone.utc).isoformat()
            }).eq("id", run_id).execute()
        else:
            supabase.table("openclaw_agent_runs").update({
                "status": "completed",
                "evaluated_count": stats["evaluated"],
                "qualified_count": stats["qualified"],
                "ambiguous_count": stats["ambiguous"],
                "disqualified_count": stats["disqualified"],
                "error_count": stats["error"],
                "completed_at": datetime.now(timezone.utc).isoformat()
            }).eq("id", run_id).execute()
        
    except Exception as e:
        print(f"[*] Top-level error during cycle: {e}")
        if job_ids:
            supabase.table("jobs").update({"agent_status": "error"}).in_("id", job_ids).eq("agent_status", "in_progress").execute()
            
        supabase.table("openclaw_agent_runs").update({
            "status": "failed",
            "error_message": str(e),
            "completed_at": datetime.now(timezone.utc).isoformat()
        }).eq("id", run_id).execute()
        sys.exit(1)
        
    # Export CSV
    export_config = config.get("exports", {})
    csv_path = None
    if export_config.get("enabled", True):
        format_val = export_config.get("format", "csv")
        out_dir = export_config.get("output_dir", "outputs")
        out_path = os.path.join(os.path.dirname(__file__), "..", out_dir)
        os.makedirs(out_path, exist_ok=True)
        
        if format_val.lower() == "csv":
            print("[*] Exporting results to CSV...")
            ranked_resp = supabase.table("v_openclaw_ranked_jobs").select("*").execute()
            ranked_jobs = ranked_resp.data
            
            if ranked_jobs:
                csv_path = os.path.join(out_path, f"openclaw_export_{datetime.now().strftime('%Y%m%d_%H%M%S')}.csv")
                
                with open(csv_path, 'w', newline='', encoding='utf-8') as f:
                    keys = ranked_jobs[0].keys()
                    writer = csv.DictWriter(f, fieldnames=keys)
                    writer.writeheader()
                    for rj in ranked_jobs:
                        row = {}
                        for k, v in rj.items():
                            if isinstance(v, (list, dict)):
                                row[k] = json.dumps(v)
                            else:
                                row[k] = v
                        writer.writerow(row)
                print(f"  CSV exported to {csv_path}")

    # Notifications
    notif_config = config.get("notifications", {})
    if notif_config.get("enabled", True):
        channel = notif_config.get("channel", "console")
        
        if quota_exhausted:
            msg = f"OpenClaw run ABORTED due to quota/rate limits.\nEvaluated before limit: {stats['evaluated']}\n"
        else:
            msg = f"OpenClaw run complete.\nEvaluated: {stats['evaluated']}\nQualified: {stats['qualified']}\nAmbiguous: {stats['ambiguous']}\nDisqualified: {stats['disqualified']}\nError: {stats['error']}\n"
        
        if csv_path:
            msg += f"\nCSV Export Path: {csv_path}\n"
            
        top_resp = supabase.table("v_openclaw_ranked_jobs").select("company_name, job_title, ats_score, listing_link").eq("decision", "QUALIFIED").order("ats_score", desc=True).limit(5).execute()
        top_jobs = top_resp.data
        if top_jobs:
            msg += "\nTop 5 Qualified Jobs:\n"
            for tj in top_jobs:
                msg += f"- {tj.get('company_name')} | {tj.get('job_title')} | Score: {tj.get('ats_score')} | Link: {tj.get('listing_link')}\n"
        else:
            msg += "\nNo qualified jobs found in this run.\n"
        
        if channel == "console":
            print("\n=== Notification Summary ===")
            print(msg)
            print("============================")
        elif channel == "webhook":
            webhook_url = os.getenv(notif_config.get("webhook_url_env", "NOTIFICATION_WEBHOOK_URL"))
            if webhook_url:
                import urllib.request
                import urllib.error
                req = urllib.request.Request(
                    webhook_url, 
                    data=json.dumps({"text": msg}).encode('utf-8'), 
                    headers={'Content-Type': 'application/json'}
                )
                try:
                    urllib.request.urlopen(req)
                    print("[*] Webhook notification sent.")
                except urllib.error.URLError as e:
                    print(f"Error sending webhook: {e}")
            else:
                print("Webhook URL not found in environment.")

    print("=== Cycle complete ===")

if __name__ == "__main__":
    main()
