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
  application_stage: string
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
  stage?: string
  evaluatedFrom?: string
  evaluatedTo?: string
  postedFrom?: string
  postedTo?: string
}

export type SortColumn = 'company_name' | 'job_title' | 'ats_score' | 'decision' | 'evaluated_at' | 'posted_at'
export type SortDir = 'asc' | 'desc'

const VALID_SORT_COLUMNS = new Set<SortColumn>([
  'company_name', 'job_title', 'ats_score', 'decision', 'evaluated_at', 'posted_at',
])

type RawParams = Record<string, string | string[] | undefined>

function sp(params: RawParams, key: string): string | undefined {
  const v = params[key]
  return Array.isArray(v) ? v[0] : v
}

export interface ParsedApprovedParams {
  page: number
  pageSize: number
  sort: SortColumn
  dir: SortDir
  filters: ApprovedFilters
}

export function parseApprovedParams(params: RawParams): ParsedApprovedParams {
  const rawPage = parseInt(sp(params, 'page') ?? '', 10)
  const page = Number.isFinite(rawPage) && rawPage > 0 ? rawPage : 1

  const rawSize = parseInt(sp(params, 'page_size') ?? '', 10)
  const pageSize = [25, 50, 100].includes(rawSize) ? rawSize
    : rawSize > 100 ? 100
    : 25

  const rawSort = sp(params, 'sort') ?? ''
  const sort: SortColumn = VALID_SORT_COLUMNS.has(rawSort as SortColumn)
    ? (rawSort as SortColumn)
    : 'ats_score'

  const rawDir = sp(params, 'dir')
  const dir: SortDir = rawDir === 'asc' ? 'asc' : 'desc'

  const filters: ApprovedFilters = {}
  const search       = sp(params, 'search');    if (search)      filters.search        = search
  const source       = sp(params, 'source');    if (source)      filters.source        = source
  const decision     = sp(params, 'decision');  if (decision)    filters.decision      = decision
  const stage        = sp(params, 'stage');     if (stage)       filters.stage         = stage
  const evalFrom     = sp(params, 'eval_from'); if (evalFrom)    filters.evaluatedFrom = evalFrom
  const evalTo       = sp(params, 'eval_to');   if (evalTo)      filters.evaluatedTo   = evalTo
  const postedFrom   = sp(params, 'posted_from');if(postedFrom)  filters.postedFrom    = postedFrom
  const postedTo     = sp(params, 'posted_to'); if (postedTo)    filters.postedTo      = postedTo

  return { page, pageSize, sort, dir, filters }
}
