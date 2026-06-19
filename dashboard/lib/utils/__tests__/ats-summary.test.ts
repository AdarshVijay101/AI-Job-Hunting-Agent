import { describe, it, expect } from 'vitest'
import { parseAtsSummaryParams } from '../ats-summary'

describe('parseAtsSummaryParams', () => {
  it('returns defaults when called with empty object', () => {
    const r = parseAtsSummaryParams({})
    expect(r.page).toBe(1)
    expect(r.pageSize).toBe(25)
    expect(r.sort).toBe('evaluated_at')
    expect(r.dir).toBe('desc')
    expect(r.filters).toEqual({})
  })

  it('coerces page string to number', () => {
    expect(parseAtsSummaryParams({ page: '3' }).page).toBe(3)
  })

  it('defaults page to 1 when non-numeric', () => {
    expect(parseAtsSummaryParams({ page: 'abc' }).page).toBe(1)
  })

  it('defaults page to 1 when zero or negative', () => {
    expect(parseAtsSummaryParams({ page: '0' }).page).toBe(1)
    expect(parseAtsSummaryParams({ page: '-1' }).page).toBe(1)
  })

  it('clamps pageSize: below minimum → 25', () => {
    expect(parseAtsSummaryParams({ page_size: '10' }).pageSize).toBe(25)
  })

  it('accepts valid pageSize 25', () => {
    expect(parseAtsSummaryParams({ page_size: '25' }).pageSize).toBe(25)
  })

  it('accepts valid pageSize 50', () => {
    expect(parseAtsSummaryParams({ page_size: '50' }).pageSize).toBe(50)
  })

  it('accepts valid pageSize 100', () => {
    expect(parseAtsSummaryParams({ page_size: '100' }).pageSize).toBe(100)
  })

  it('clamps pageSize: above maximum → 100', () => {
    expect(parseAtsSummaryParams({ page_size: '500' }).pageSize).toBe(100)
  })

  it('accepts valid sort columns', () => {
    expect(parseAtsSummaryParams({ sort: 'ats_score' }).sort).toBe('ats_score')
    expect(parseAtsSummaryParams({ sort: 'company_name' }).sort).toBe('company_name')
    expect(parseAtsSummaryParams({ sort: 'proof_rows' }).sort).toBe('proof_rows')
    expect(parseAtsSummaryParams({ sort: 'matched_rows' }).sort).toBe('matched_rows')
    expect(parseAtsSummaryParams({ sort: 'missing_rows' }).sort).toBe('missing_rows')
  })

  it('falls back to evaluated_at for unknown sort column', () => {
    expect(parseAtsSummaryParams({ sort: 'bad_col' }).sort).toBe('evaluated_at')
  })

  it('accepts asc dir', () => {
    expect(parseAtsSummaryParams({ dir: 'asc' }).dir).toBe('asc')
  })

  it('defaults to desc for unknown dir', () => {
    expect(parseAtsSummaryParams({ dir: 'bad' }).dir).toBe('desc')
  })

  it('passes filter strings through unchanged', () => {
    const r = parseAtsSummaryParams({
      search:    'engineer',
      decision:  'QUALIFIED',
      eval_from: '2026-01-01',
      eval_to:   '2026-06-01',
    })
    expect(r.filters.search).toBe('engineer')
    expect(r.filters.decision).toBe('QUALIFIED')
    expect(r.filters.evalFrom).toBe('2026-01-01')
    expect(r.filters.evalTo).toBe('2026-06-01')
  })

  it('omits undefined filters from the filters object', () => {
    const r = parseAtsSummaryParams({ decision: 'AMBIGUOUS' })
    expect(r.filters.decision).toBe('AMBIGUOUS')
    expect('search' in r.filters).toBe(false)
  })

  it('handles array searchParam values by taking first element', () => {
    expect(parseAtsSummaryParams({ decision: ['QUALIFIED', 'AMBIGUOUS'] }).filters.decision).toBe('QUALIFIED')
  })
})
