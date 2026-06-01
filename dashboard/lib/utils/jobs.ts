export interface AllJob {
  id: string
  source: string
  company_name: string | null
  job_title: string | null
  location: string | null
  listing_link: string | null
  posted_at: string | null
  date_added: string | null
  prefilter_decision: string
  agent_status: string
  final_bucket: string | null
  latest_ats_score: number | null
  latest_evaluated_at: string | null
  prefilter_reasons: { reason_code: string; reason_text: string }[] | null
  disqualifier_flags: { reason_code: string; reason_text: string }[] | null
  jd: string | null
  // dimension scores — merged from job_evaluations (is_latest=true), null if not yet evaluated
  evaluation_id: string | null
  tech_stack_score: number | null
  seniority_score: number | null
  domain_score: number | null
  clearance_score: number | null
  overall_fit_score: number | null
  reasoning_summary: string | null
  top_strengths: string[] | null
  top_gaps: string[] | null
  missing_required_skills: string[] | null
  risk_flags: string[] | null
  hard_gate_found: boolean | null
}

export interface AllJobFilters {
  source?: string
  prefilterDecision?: string
  agentStatus?: string
  finalBucket?: string
  company?: string
  dateFrom?: string
  dateTo?: string
}

export type AllJobSortColumn =
  | 'company_name'
  | 'job_title'
  | 'source'
  | 'prefilter_decision'
  | 'agent_status'
  | 'final_bucket'
  | 'latest_ats_score'
  | 'date_added'

export type AllJobSortDir = 'asc' | 'desc'

export function filterAllJobs(jobs: AllJob[], filters: AllJobFilters): AllJob[] {
  const { source, prefilterDecision, agentStatus, finalBucket, company, dateFrom, dateTo } = filters
  const hasDate = !!(dateFrom || dateTo)

  return jobs.filter(job => {
    if (source            && source            !== job.source)            return false
    if (prefilterDecision && prefilterDecision !== job.prefilter_decision) return false
    if (agentStatus       && agentStatus       !== job.agent_status)       return false
    if (finalBucket       && finalBucket       !== (job.final_bucket ?? '')) return false
    if (company && !(
      (job.company_name ?? '').toLowerCase().includes(company.toLowerCase()) ||
      (job.job_title ?? '').toLowerCase().includes(company.toLowerCase())
    )) return false

    if (hasDate) {
      if (!job.date_added) return false
      const ts = job.date_added.slice(0, 10)
      if (dateFrom && ts < dateFrom) return false
      if (dateTo   && ts > dateTo)   return false
    }

    return true
  })
}

export function sortAllJobs(jobs: AllJob[], column: AllJobSortColumn, dir: AllJobSortDir): AllJob[] {
  return [...jobs].sort((a, b) => {
    let cmp = 0

    if (column === 'latest_ats_score') {
      const av = a.latest_ats_score ?? -1
      const bv = b.latest_ats_score ?? -1
      cmp = av - bv
    } else if (column === 'date_added') {
      cmp = (a.date_added ?? '').localeCompare(b.date_added ?? '')
    } else {
      const av = ((a[column] as string | null) ?? '').toLowerCase()
      const bv = ((b[column] as string | null) ?? '').toLowerCase()
      cmp = av.localeCompare(bv)
    }

    return dir === 'asc' ? cmp : -cmp
  })
}
