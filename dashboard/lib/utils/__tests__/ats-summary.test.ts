import { describe, it, expect } from 'vitest'
import { filterAtsSummaryRows, sortAtsSummaryRows, type AtsSummaryRow } from '../ats-summary'

const makeRow = (
  overrides: Partial<AtsSummaryRow> = {}
): AtsSummaryRow => ({
  evaluation_id:       crypto.randomUUID(),
  job_id:              crypto.randomUUID(),
  resume_id:           null,
  resume_name:         'My Resume',
  target_role:         null,
  company_name:        'Acme',
  job_title:           'Engineer',
  location:            'Remote',
  listing_link:        'https://example.com',
  source:              'LinkedIn',
  ats_score:           80,
  decision:            'QUALIFIED',
  confidence:          null,
  tech_stack_score:    80,
  seniority_score:     80,
  domain_score:        80,
  clearance_score:     80,
  overall_fit_score:   80,
  latest_ats_score:    80,
  final_bucket:        'QUALIFIED',
  evaluated_at:        '2026-05-15T10:00:00Z',
  proof_rows:          10,
  matched_rows:        8,
  missing_rows:        2,
  hard_gate_rows:      1,
  hard_gate_failed_rows: 0,
  required_rows:       6,
  required_matched_rows: 5,
  preferred_rows:      3,
  preferred_matched_rows: 2,
  model_name:             null,
  ...overrides,
})

const ROWS: AtsSummaryRow[] = [
  makeRow({ company_name: 'Acme',   job_title: 'Engineer',  decision: 'QUALIFIED',    evaluated_at: '2026-05-01T10:00:00Z', ats_score: 85, proof_rows: 12, matched_rows: 10, missing_rows: 2 }),
  makeRow({ company_name: 'Beta',   job_title: 'Manager',   decision: 'AMBIGUOUS',    evaluated_at: '2026-05-15T10:00:00Z', ats_score: 60, proof_rows:  8, matched_rows:  5, missing_rows: 3 }),
  makeRow({ company_name: 'Gamma',  job_title: 'Analyst',   decision: 'DISQUALIFIED', evaluated_at: '2026-06-01T10:00:00Z', ats_score: 30, proof_rows:  5, matched_rows:  2, missing_rows: 3 }),
  makeRow({ company_name: 'Delta',  job_title: 'Engineer',  decision: 'QUALIFIED',    evaluated_at: '2026-05-20T10:00:00Z', ats_score: 90, proof_rows: 15, matched_rows: 13, missing_rows: 2 }),
]

// ─── filterAtsSummaryRows ──────────────────────────────────────────────────────

describe('filterAtsSummaryRows', () => {
  it('no filters returns all rows', () =>
    expect(filterAtsSummaryRows(ROWS, {})).toHaveLength(4))

  it('empty search returns all rows', () =>
    expect(filterAtsSummaryRows(ROWS, { search: '' })).toHaveLength(4))

  it('search matches company_name (partial, case-insensitive)', () =>
    expect(filterAtsSummaryRows(ROWS, { search: 'acme' })).toHaveLength(1))

  it('search matches job_title (partial, case-insensitive)', () =>
    expect(filterAtsSummaryRows(ROWS, { search: 'engineer' })).toHaveLength(2))

  it('search with no match returns empty', () =>
    expect(filterAtsSummaryRows(ROWS, { search: 'zzz' })).toHaveLength(0))

  it('filters by decision', () =>
    expect(filterAtsSummaryRows(ROWS, { decision: 'QUALIFIED' })).toHaveLength(2))

  it('empty decision string returns all rows', () =>
    expect(filterAtsSummaryRows(ROWS, { decision: '' })).toHaveLength(4))

  it('unknown decision returns empty', () =>
    expect(filterAtsSummaryRows(ROWS, { decision: 'UNKNOWN' })).toHaveLength(0))

  it('dateFrom includes rows on or after the date', () =>
    expect(filterAtsSummaryRows(ROWS, { dateFrom: '2026-05-15' })).toHaveLength(3))

  it('dateTo includes rows on or before the date', () =>
    expect(filterAtsSummaryRows(ROWS, { dateTo: '2026-05-15' })).toHaveLength(2))

  it('dateFrom + dateTo is a window', () =>
    expect(filterAtsSummaryRows(ROWS, { dateFrom: '2026-05-10', dateTo: '2026-05-20' })).toHaveLength(2))

  it('null evaluated_at excluded when date filter active', () => {
    const rows = [makeRow({ evaluated_at: null }), ...ROWS]
    expect(filterAtsSummaryRows(rows, { dateFrom: '2026-05-01' })).toHaveLength(4)
  })

  it('null evaluated_at kept when no date filter', () => {
    const rows = [makeRow({ evaluated_at: null }), ...ROWS]
    expect(filterAtsSummaryRows(rows, {})).toHaveLength(5)
  })

  it('search + decision compose (AND)', () =>
    expect(filterAtsSummaryRows(ROWS, { search: 'engineer', decision: 'QUALIFIED' })).toHaveLength(2))

  it('empty input returns empty', () =>
    expect(filterAtsSummaryRows([], { decision: 'QUALIFIED' })).toEqual([]))
})

// ─── sortAtsSummaryRows ────────────────────────────────────────────────────────

describe('sortAtsSummaryRows', () => {
  it('sorts by ats_score desc', () => {
    const result = sortAtsSummaryRows(ROWS, 'ats_score', 'desc')
    expect(result.map(r => r.ats_score)).toEqual([90, 85, 60, 30])
  })

  it('sorts by ats_score asc', () => {
    const result = sortAtsSummaryRows(ROWS, 'ats_score', 'asc')
    expect(result.map(r => r.ats_score)).toEqual([30, 60, 85, 90])
  })

  it('sorts by company_name asc', () => {
    const result = sortAtsSummaryRows(ROWS, 'company_name', 'asc')
    expect(result.map(r => r.company_name)).toEqual(['Acme', 'Beta', 'Delta', 'Gamma'])
  })

  it('sorts by company_name desc', () => {
    const result = sortAtsSummaryRows(ROWS, 'company_name', 'desc')
    expect(result.map(r => r.company_name)).toEqual(['Gamma', 'Delta', 'Beta', 'Acme'])
  })

  it('sorts by decision: QUALIFIED before AMBIGUOUS before DISQUALIFIED', () => {
    const result = sortAtsSummaryRows(ROWS, 'decision', 'asc')
    expect(result.map(r => r.decision)).toEqual(['QUALIFIED', 'QUALIFIED', 'AMBIGUOUS', 'DISQUALIFIED'])
  })

  it('sorts by evaluated_at desc (newest first)', () => {
    const result = sortAtsSummaryRows(ROWS, 'evaluated_at', 'desc')
    expect(result[0].evaluated_at).toBe('2026-06-01T10:00:00Z')
  })

  it('sorts by proof_rows desc', () => {
    const result = sortAtsSummaryRows(ROWS, 'proof_rows', 'desc')
    expect(result.map(r => r.proof_rows)).toEqual([15, 12, 8, 5])
  })

  it('sorts by matched_rows asc', () => {
    const result = sortAtsSummaryRows(ROWS, 'matched_rows', 'asc')
    expect(result.map(r => r.matched_rows)).toEqual([2, 5, 10, 13])
  })

  it('sorts by missing_rows desc', () => {
    const result = sortAtsSummaryRows(ROWS, 'missing_rows', 'desc')
    expect(result.map(r => r.missing_rows)).toEqual([3, 3, 2, 2])
  })

  it('does not mutate the original array', () => {
    const copy = [...ROWS]
    sortAtsSummaryRows(ROWS, 'ats_score', 'desc')
    expect(ROWS).toEqual(copy)
  })

  it('empty input returns empty', () =>
    expect(sortAtsSummaryRows([], 'ats_score', 'desc')).toEqual([]))
})
