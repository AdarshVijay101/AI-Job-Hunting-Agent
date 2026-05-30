export interface ApprovedJob {
  job_id: string
  source: string
  company_name: string | null
  job_title: string | null
  location: string | null
  listing_link: string | null
  posted_at: string | null
  final_bucket: string | null
  latest_ats_score: number | null
  latest_evaluated_at: string | null
  is_bookmarked: boolean
  notes: string | null
  evaluation_id: string
  ats_score: number
  decision: string
  confidence: number | null
  tech_stack_score: number | null
  seniority_score: number | null
  domain_score: number | null
  clearance_score: number | null
  overall_fit_score: number | null
  reasoning_summary: string | null
  recommendation: string | null
  top_strengths: string[] | null
  top_gaps: string[] | null
  matched_required_skills: string[] | null
  missing_required_skills: string[] | null
  hard_gate_found: boolean
  risk_flags: string[] | null
  evaluated_at: string | null
  jd: string | null
}

export interface ApprovedFilters {
  source?: string
  decision?: string
  dateFrom?: string
  dateTo?: string
}

export function filterApprovedJobs(jobs: ApprovedJob[], filters: ApprovedFilters): ApprovedJob[] {
  const { source, decision, dateFrom, dateTo } = filters
  const hasDate = !!(dateFrom || dateTo)

  return jobs.filter(job => {
    if (source   && source   !== job.source)   return false
    if (decision && decision !== job.decision) return false

    if (hasDate) {
      if (!job.evaluated_at) return false
      const ts = job.evaluated_at.slice(0, 10)
      if (dateFrom && ts < dateFrom) return false
      if (dateTo   && ts > dateTo)   return false
    }

    return true
  })
}
