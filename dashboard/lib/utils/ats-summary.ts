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
}

export interface AtsSummaryFilters {
  search?: string
  decision?: string
  dateFrom?: string
  dateTo?: string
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

const DECISION_ORDER: Record<string, number> = { QUALIFIED: 0, AMBIGUOUS: 1, DISQUALIFIED: 2 }

export function filterAtsSummaryRows(rows: AtsSummaryRow[], filters: AtsSummaryFilters): AtsSummaryRow[] {
  const { search, decision, dateFrom, dateTo } = filters
  const hasDate = !!(dateFrom || dateTo)
  const q = search?.toLowerCase()

  return rows.filter(row => {
    if (q && !(
      (row.company_name ?? '').toLowerCase().includes(q) ||
      (row.job_title ?? '').toLowerCase().includes(q)
    )) return false

    if (decision && decision !== row.decision) return false

    if (hasDate) {
      if (!row.evaluated_at) return false
      const ts = row.evaluated_at.slice(0, 10)
      if (dateFrom && ts < dateFrom) return false
      if (dateTo   && ts > dateTo)   return false
    }

    return true
  })
}

export function sortAtsSummaryRows(
  rows: AtsSummaryRow[],
  column: AtsSummarySortColumn,
  dir: SortDir,
): AtsSummaryRow[] {
  return [...rows].sort((a, b) => {
    let cmp = 0

    if (column === 'ats_score') {
      cmp = (a.ats_score ?? 0) - (b.ats_score ?? 0)
    } else if (column === 'decision') {
      cmp = (DECISION_ORDER[a.decision ?? ''] ?? 99) - (DECISION_ORDER[b.decision ?? ''] ?? 99)
    } else if (column === 'evaluated_at') {
      cmp = (a.evaluated_at ?? '').localeCompare(b.evaluated_at ?? '')
    } else if (column === 'proof_rows') {
      cmp = a.proof_rows - b.proof_rows
    } else if (column === 'matched_rows') {
      cmp = a.matched_rows - b.matched_rows
    } else if (column === 'missing_rows') {
      cmp = a.missing_rows - b.missing_rows
    } else {
      const av = ((a[column] as string | null) ?? '').toLowerCase()
      const bv = ((b[column] as string | null) ?? '').toLowerCase()
      cmp = av.localeCompare(bv)
    }

    return dir === 'asc' ? cmp : -cmp
  })
}
