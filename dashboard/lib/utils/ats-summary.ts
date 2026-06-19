export interface AtsSummaryRow {
  evaluation_id: string
  job_id: string
  resume_id: string | null
  resume_name: string | null
  target_role: string | null
  company_name: string | null
  job_title: string | null
  location: string | null
  listing_link: string | null
  source: string | null
  ats_score: number | null
  decision: string | null
  confidence: number | null
  tech_stack_score: number | null
  seniority_score: number | null
  domain_score: number | null
  clearance_score: number | null
  overall_fit_score: number | null
  latest_ats_score: number | null
  final_bucket: string | null
  model_name: string | null
  evaluated_at: string | null
  proof_rows: number
  matched_rows: number
  missing_rows: number
  hard_gate_rows: number
  hard_gate_failed_rows: number
  required_rows: number
  required_matched_rows: number
  preferred_rows: number
  preferred_matched_rows: number
  application_stage: string
  notes: string | null
}

export interface AtsSummaryFilters {
  search?: string
  source?: string
  decision?: string
  evalFrom?: string
  evalTo?: string
}

export type AtsSummarySortColumn =
  | 'company_name'
  | 'job_title'
  | 'ats_score'
  | 'decision'
  | 'evaluated_at'
  | 'proof_rows'
  | 'matched_rows'
  | 'missing_rows'

export type SortDir = 'asc' | 'desc'

const VALID_SORT_COLUMNS = new Set<AtsSummarySortColumn>([
  'company_name', 'job_title', 'ats_score', 'decision',
  'evaluated_at', 'proof_rows', 'matched_rows', 'missing_rows',
])

type RawParams = Record<string, string | string[] | undefined>

function sp(params: RawParams, key: string): string | undefined {
  const v = params[key]
  return Array.isArray(v) ? v[0] : v
}

export interface ParsedAtsSummaryParams {
  page: number
  pageSize: number
  sort: AtsSummarySortColumn
  dir: SortDir
  filters: AtsSummaryFilters
}

export function parseAtsSummaryParams(params: RawParams): ParsedAtsSummaryParams {
  const rawPage = parseInt(sp(params, 'page') ?? '', 10)
  const page = Number.isFinite(rawPage) && rawPage > 0 ? rawPage : 1

  const rawSize = parseInt(sp(params, 'page_size') ?? '', 10)
  const pageSize = [25, 50, 100].includes(rawSize) ? rawSize
    : rawSize > 100 ? 100
    : 25

  const rawSort = sp(params, 'sort') ?? ''
  const sort: AtsSummarySortColumn = VALID_SORT_COLUMNS.has(rawSort as AtsSummarySortColumn)
    ? (rawSort as AtsSummarySortColumn)
    : 'evaluated_at'

  const rawDir = sp(params, 'dir')
  const dir: SortDir = rawDir === 'asc' ? 'asc' : 'desc'

  const filters: AtsSummaryFilters = {}
  const search   = sp(params, 'search');    if (search)   filters.search   = search
  const source   = sp(params, 'source');    if (source)   filters.source   = source
  const decision = sp(params, 'decision');  if (decision) filters.decision = decision
  const evalFrom = sp(params, 'eval_from'); if (evalFrom) filters.evalFrom = evalFrom
  const evalTo   = sp(params, 'eval_to');   if (evalTo)   filters.evalTo   = evalTo

  return { page, pageSize, sort, dir, filters }
}
