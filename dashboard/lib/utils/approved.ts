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
  search?: string
  source?: string
  decision?: string
  evaluatedFrom?: string
  evaluatedTo?: string
  postedFrom?: string
  postedTo?: string
}

export function filterApprovedJobs(jobs: ApprovedJob[], filters: ApprovedFilters): ApprovedJob[] {
  const { search, source, decision, evaluatedFrom, evaluatedTo, postedFrom, postedTo } = filters
  const q = search?.toLowerCase()

  return jobs.filter(job => {
    if (q && !(
      (job.company_name ?? '').toLowerCase().includes(q) ||
      (job.job_title ?? '').toLowerCase().includes(q)
    )) return false
    if (source   && source   !== job.source)   return false
    if (decision && decision !== job.decision) return false

    if (evaluatedFrom || evaluatedTo) {
      if (!job.evaluated_at) return false
      const ts = job.evaluated_at.slice(0, 10)
      if (evaluatedFrom && ts < evaluatedFrom) return false
      if (evaluatedTo   && ts > evaluatedTo)   return false
    }

    if (postedFrom || postedTo) {
      if (!job.posted_at) return false
      const ts = job.posted_at.slice(0, 10)
      if (postedFrom && ts < postedFrom) return false
      if (postedTo   && ts > postedTo)   return false
    }

    return true
  })
}

export type SortColumn = 'company_name' | 'job_title' | 'ats_score' | 'decision' | 'evaluated_at' | 'posted_at'
export type SortDir = 'asc' | 'desc'

const DECISION_ORDER: Record<string, number> = { QUALIFIED: 0, AMBIGUOUS: 1, DISQUALIFIED: 2 }

export function sortApprovedJobs(jobs: ApprovedJob[], column: SortColumn, dir: SortDir): ApprovedJob[] {
  return [...jobs].sort((a, b) => {
    let cmp = 0

    if (column === 'ats_score') {
      cmp = (a.ats_score ?? 0) - (b.ats_score ?? 0)
    } else if (column === 'decision') {
      cmp = (DECISION_ORDER[a.decision] ?? 99) - (DECISION_ORDER[b.decision] ?? 99)
    } else if (column === 'evaluated_at') {
      cmp = (a.evaluated_at ?? '').localeCompare(b.evaluated_at ?? '')
    } else if (column === 'posted_at') {
      cmp = (a.posted_at ?? '').localeCompare(b.posted_at ?? '')
    } else {
      const av = (a[column] ?? '').toLowerCase()
      const bv = (b[column] ?? '').toLowerCase()
      cmp = av.localeCompare(bv)
    }

    return dir === 'asc' ? cmp : -cmp
  })
}
