export interface ProofRow {
  match_id: string
  evaluation_id: string
  job_id: string | null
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
  evaluated_at: string | null
  requirement_type: string | null
  requirement_importance: string | null
  requirement_text: string | null
  matched: boolean
  match_strength: string | null
  jd_evidence_quote: string | null
  resume_evidence_quote: string | null
  score_awarded: number | null
  max_score: number | null
  explanation: string | null
  uncertainty_reason: string | null
  proof_created_at: string | null
}

export interface ProofFilters {
  matched?: 'all' | 'matched' | 'unmatched'
  importance?: string
  requirementType?: string
}

const IMPORTANCE_ORDER: Record<string, number> = {
  HARD_GATE:      1,
  REQUIRED:       2,
  RESPONSIBILITY: 3,
  PREFERRED:      4,
}

export function filterProofRows(rows: ProofRow[], filters: ProofFilters): ProofRow[] {
  const { matched, importance, requirementType } = filters

  return rows.filter(row => {
    if (matched === 'matched'   && !row.matched) return false
    if (matched === 'unmatched' &&  row.matched) return false

    if (importance && importance !== row.requirement_importance) return false
    if (requirementType && requirementType !== row.requirement_type) return false

    return true
  })
}

export function sortProofRows(rows: ProofRow[]): ProofRow[] {
  return [...rows].sort((a, b) => {
    const impA = IMPORTANCE_ORDER[a.requirement_importance ?? ''] ?? 5
    const impB = IMPORTANCE_ORDER[b.requirement_importance ?? ''] ?? 5
    if (impA !== impB) return impA - impB

    // Within same importance: unmatched first (more actionable)
    if (a.matched !== b.matched) return a.matched ? 1 : -1

    // Then by score descending
    return (b.score_awarded ?? 0) - (a.score_awarded ?? 0)
  })
}

export type ProofRowColor = 'green' | 'yellow' | 'red'

export function getProofRowColor(row: ProofRow): ProofRowColor {
  if (row.match_strength === 'EXACT' || row.match_strength === 'STRONG') return 'green'
  if (row.match_strength === 'PARTIAL' || row.match_strength === 'WEAK') return 'yellow'
  return 'red'
}
