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
  application_stage: string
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
  search?: string
  stage?: string
  postedFrom?: string
  postedTo?: string
  addedFrom?: string
  addedTo?: string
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
  | 'posted_at'

export type AllJobSortDir = 'asc' | 'desc'

const VALID_SORT_COLUMNS = new Set<AllJobSortColumn>([
  'company_name', 'job_title', 'source', 'prefilter_decision',
  'agent_status', 'final_bucket', 'latest_ats_score', 'date_added', 'posted_at',
])

type RawParams = Record<string, string | string[] | undefined>

function sp(params: RawParams, key: string): string | undefined {
  const v = params[key]
  return Array.isArray(v) ? v[0] : v
}

export interface ParsedJobsParams {
  page: number
  pageSize: number
  sort: AllJobSortColumn
  dir: AllJobSortDir
  filters: AllJobFilters
}

export function parseJobsParams(params: RawParams): ParsedJobsParams {
  const rawPage = parseInt(sp(params, 'page') ?? '', 10)
  const page = Number.isFinite(rawPage) && rawPage > 0 ? rawPage : 1

  const rawSize = parseInt(sp(params, 'page_size') ?? '', 10)
  const pageSize = [25, 50, 100].includes(rawSize) ? rawSize
    : rawSize > 100 ? 100
    : 25

  const rawSort = sp(params, 'sort') ?? ''
  const sort: AllJobSortColumn = VALID_SORT_COLUMNS.has(rawSort as AllJobSortColumn)
    ? (rawSort as AllJobSortColumn)
    : 'date_added'

  const rawDir = sp(params, 'dir')
  const dir: AllJobSortDir = rawDir === 'asc' ? 'asc' : 'desc'

  const filters: AllJobFilters = {}
  const search        = sp(params, 'search');     if (search)    filters.search            = search
  const source        = sp(params, 'source');     if (source)    filters.source            = source
  const prefilter     = sp(params, 'prefilter');  if (prefilter) filters.prefilterDecision = prefilter
  const agent         = sp(params, 'agent');      if (agent)     filters.agentStatus       = agent
  const bucket        = sp(params, 'bucket');     if (bucket)    filters.finalBucket       = bucket
  const stage         = sp(params, 'stage');      if (stage)     filters.stage             = stage
  const postedFrom    = sp(params, 'posted_from');if (postedFrom)filters.postedFrom        = postedFrom
  const postedTo      = sp(params, 'posted_to');  if (postedTo)  filters.postedTo          = postedTo
  const addedFrom     = sp(params, 'added_from'); if (addedFrom) filters.addedFrom         = addedFrom
  const addedTo       = sp(params, 'added_to');   if (addedTo)   filters.addedTo           = addedTo

  return { page, pageSize, sort, dir, filters }
}
