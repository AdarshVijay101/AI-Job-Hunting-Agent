# Supabase Queries

Ready-to-run SQL queries for dashboard development and debugging.

---

### 1. Approved Jobs Page
Shows only jobs that are worth looking at (Qualified/Ambiguous).
```sql
select *
from public.v_openclaw_ranked_jobs
where final_bucket in ('QUALIFIED', 'AMBIGUOUS')
order by latest_ats_score desc nulls last;
```

---

### 2. All Evaluated Jobs
Shows the complete history of evaluations.
```sql
select *
from public.v_openclaw_all_evaluated_jobs
order by evaluated_at desc;
```

---

### 3. ATS Evaluation Summary
High-level summary view for the main ATS page.
```sql
select
  evaluation_id,
  resume_name,
  company_name,
  job_title,
  ats_score,
  decision,
  proof_rows,
  matched_rows,
  missing_rows,
  hard_gate_failed_rows,
  evaluated_at
from public.v_ats_evaluation_summary
order by evaluated_at desc;
```

---

### 4. Proof Drawer (Detailed Line-by-Line Match)
Use this query when a user clicks on a specific job to open the side drawer. Replace `<evaluation_id>` with the actual ID.
```sql
select
  *
from public.v_ats_match_proof
where evaluation_id = '<evaluation_id>'
order by
  case requirement_importance
    when 'HARD_GATE' then 1
    when 'REQUIRED' then 2
    when 'RESPONSIBILITY' then 3
    when 'PREFERRED' then 4
    else 5
  end;
```

---

### 5. Debug: Recent Failed Evaluations
If you need to see why the engine failed to parse a job, check this query. The dashboard UI doesn't necessarily need to display this, but it's useful for debugging.
```sql
select
  id,
  job_id,
  reasoning_summary,
  evaluated_at
from public.job_evaluations
where parse_status = 'failed' or reasoning_summary ilike 'Failed%'
order by evaluated_at desc;
```

---

### 7. Debug: Missing Required Skills
```sql
select *
from public.v_ats_match_proof
where requirement_importance = 'REQUIRED'
  and matched = false
order by evaluated_at desc;
```

---

### 8. Debug: Hard Gate Failures
```sql
select *
from public.v_ats_match_proof
where requirement_importance = 'HARD_GATE'
  and matched = false
order by evaluated_at desc;
```

---

### 9. Debug: Top Matched Requirements
```sql
select *
from public.v_ats_match_proof
where matched = true
  and match_strength in ('EXACT', 'STRONG')
order by score_awarded desc
limit 20;
```

---

### 10. Debug: Proof Count Check
Verify that the proof row counts map correctly to the active evaluations.
```sql
select
  e.id as evaluation_id,
  e.job_id,
  e.decision,
  count(m.id) as proof_rows
from public.job_evaluations e
left join public.ats_requirement_matches m
  on m.evaluation_id = e.id
where e.is_latest = true
group by e.id, e.job_id, e.decision
order by proof_rows asc;
```
