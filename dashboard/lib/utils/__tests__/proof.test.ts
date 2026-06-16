import { describe, it, expect } from 'vitest'
import { filterProofRows, sortProofRows, getProofRowColor, type ProofRow } from '../proof'

const makeRow = (overrides: Partial<ProofRow> = {}): ProofRow => ({
  match_id:               crypto.randomUUID(),
  evaluation_id:          crypto.randomUUID(),
  job_id:                 null,
  resume_id:              null,
  resume_name:            'My Resume',
  target_role:            null,
  company_name:           'Acme',
  job_title:              'Engineer',
  location:               'Remote',
  listing_link:           'https://example.com',
  source:                 'LinkedIn',
  ats_score:              80,
  decision:               'QUALIFIED',
  confidence:             null,
  tech_stack_score:       80,
  seniority_score:        80,
  domain_score:           80,
  clearance_score:        80,
  overall_fit_score:      80,
  evaluated_at:           '2026-05-15T10:00:00Z',
  requirement_type:       'tech_stack',
  requirement_importance: 'REQUIRED',
  requirement_text:       'TypeScript',
  matched:                true,
  match_strength:         'STRONG',
  jd_evidence_quote:      'TypeScript required',
  resume_evidence_quote:  '4 years TypeScript',
  score_awarded:          4.5,
  max_score:              5.0,
  explanation:            'Strong match',
  uncertainty_reason:     null,
  proof_created_at:       '2026-05-15T10:00:00Z',
  ...overrides,
})

// ─── filterProofRows ──────────────────────────────────────────────────────────

describe('filterProofRows', () => {
  const ROWS = [
    makeRow({ matched: true,  requirement_importance: 'HARD_GATE', requirement_type: 'clearance' }),
    makeRow({ matched: false, requirement_importance: 'REQUIRED',  requirement_type: 'tech_stack' }),
    makeRow({ matched: true,  requirement_importance: 'PREFERRED', requirement_type: 'domain' }),
    makeRow({ matched: false, requirement_importance: 'REQUIRED',  requirement_type: 'seniority' }),
  ]

  it('no filters returns all rows', () =>
    expect(filterProofRows(ROWS, {})).toHaveLength(4))

  it('matched=all returns all rows', () =>
    expect(filterProofRows(ROWS, { matched: 'all' })).toHaveLength(4))

  it('matched=matched returns only matched rows', () =>
    expect(filterProofRows(ROWS, { matched: 'matched' })).toHaveLength(2))

  it('matched=unmatched returns only unmatched rows', () =>
    expect(filterProofRows(ROWS, { matched: 'unmatched' })).toHaveLength(2))

  it('filters by importance', () =>
    expect(filterProofRows(ROWS, { importance: 'REQUIRED' })).toHaveLength(2))

  it('empty importance string returns all rows', () =>
    expect(filterProofRows(ROWS, { importance: '' })).toHaveLength(4))

  it('unknown importance returns empty', () =>
    expect(filterProofRows(ROWS, { importance: 'UNKNOWN' })).toHaveLength(0))

  it('filters by requirementType', () =>
    expect(filterProofRows(ROWS, { requirementType: 'tech_stack' })).toHaveLength(1))

  it('empty requirementType returns all rows', () =>
    expect(filterProofRows(ROWS, { requirementType: '' })).toHaveLength(4))

  it('matched + importance compose (AND)', () =>
    expect(filterProofRows(ROWS, { matched: 'unmatched', importance: 'REQUIRED' })).toHaveLength(2))

  it('matched + requirementType compose (AND)', () =>
    expect(filterProofRows(ROWS, { matched: 'matched', requirementType: 'clearance' })).toHaveLength(1))

  it('empty input returns empty', () =>
    expect(filterProofRows([], { matched: 'matched' })).toEqual([]))
})

// ─── sortProofRows ────────────────────────────────────────────────────────────

describe('sortProofRows', () => {
  it('sorts by importance: HARD_GATE → REQUIRED → RESPONSIBILITY → PREFERRED', () => {
    const rows = [
      makeRow({ requirement_importance: 'PREFERRED' }),
      makeRow({ requirement_importance: 'REQUIRED' }),
      makeRow({ requirement_importance: 'HARD_GATE' }),
      makeRow({ requirement_importance: 'RESPONSIBILITY' }),
    ]
    const result = sortProofRows(rows)
    expect(result.map(r => r.requirement_importance)).toEqual([
      'HARD_GATE', 'REQUIRED', 'RESPONSIBILITY', 'PREFERRED',
    ])
  })

  it('within same importance, unmatched rows sort before matched', () => {
    const rows = [
      makeRow({ requirement_importance: 'REQUIRED', matched: true,  score_awarded: 5 }),
      makeRow({ requirement_importance: 'REQUIRED', matched: false, score_awarded: 0 }),
      makeRow({ requirement_importance: 'REQUIRED', matched: true,  score_awarded: 4 }),
    ]
    const result = sortProofRows(rows)
    expect(result[0].matched).toBe(false)
  })

  it('within same importance and match status, higher score first', () => {
    const rows = [
      makeRow({ requirement_importance: 'REQUIRED', matched: true, score_awarded: 3 }),
      makeRow({ requirement_importance: 'REQUIRED', matched: true, score_awarded: 5 }),
      makeRow({ requirement_importance: 'REQUIRED', matched: true, score_awarded: 4 }),
    ]
    const result = sortProofRows(rows)
    expect(result.map(r => r.score_awarded)).toEqual([5, 4, 3])
  })

  it('unknown importance sorts last', () => {
    const rows = [
      makeRow({ requirement_importance: 'UNKNOWN' }),
      makeRow({ requirement_importance: 'HARD_GATE' }),
    ]
    const result = sortProofRows(rows)
    expect(result[0].requirement_importance).toBe('HARD_GATE')
  })

  it('does not mutate the original array', () => {
    const rows = [
      makeRow({ requirement_importance: 'PREFERRED' }),
      makeRow({ requirement_importance: 'HARD_GATE' }),
    ]
    const copy = [...rows]
    sortProofRows(rows)
    expect(rows).toEqual(copy)
  })

  it('empty input returns empty', () =>
    expect(sortProofRows([])).toEqual([]))
})

// ─── getProofRowColor ─────────────────────────────────────────────────────────

describe('getProofRowColor', () => {
  it('EXACT → green', () =>
    expect(getProofRowColor(makeRow({ match_strength: 'EXACT',   matched: true  }))).toBe('green'))

  it('STRONG → green', () =>
    expect(getProofRowColor(makeRow({ match_strength: 'STRONG',  matched: true  }))).toBe('green'))

  it('PARTIAL → yellow', () =>
    expect(getProofRowColor(makeRow({ match_strength: 'PARTIAL', matched: true  }))).toBe('yellow'))

  it('WEAK → yellow', () =>
    expect(getProofRowColor(makeRow({ match_strength: 'WEAK',    matched: true  }))).toBe('yellow'))

  it('NONE → red', () =>
    expect(getProofRowColor(makeRow({ match_strength: 'NONE',    matched: false }))).toBe('red'))

  it('null match_strength → red', () =>
    expect(getProofRowColor(makeRow({ match_strength: null,      matched: false }))).toBe('red'))

  it('unmatched HARD_GATE with NONE → red', () =>
    expect(getProofRowColor(makeRow({
      match_strength:         'NONE',
      matched:                false,
      requirement_importance: 'HARD_GATE',
    }))).toBe('red'))

  it('matched STRONG HARD_GATE → green', () =>
    expect(getProofRowColor(makeRow({
      match_strength:         'STRONG',
      matched:                true,
      requirement_importance: 'HARD_GATE',
    }))).toBe('green'))
})
