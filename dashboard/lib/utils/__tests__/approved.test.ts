import { describe, it, expect } from 'vitest'
import { parseApprovedParams } from '../approved'

describe('parseApprovedParams', () => {
  it('returns defaults when called with empty object', () => {
    const r = parseApprovedParams({})
    expect(r.page).toBe(1)
    expect(r.pageSize).toBe(25)
    expect(r.sort).toBe('ats_score')
    expect(r.dir).toBe('desc')
    expect(r.filters).toEqual({})
  })

  it('coerces page string to number', () => {
    expect(parseApprovedParams({ page: '2' }).page).toBe(2)
  })

  it('defaults page to 1 when non-numeric', () => {
    expect(parseApprovedParams({ page: 'nope' }).page).toBe(1)
  })

  it('defaults page to 1 when zero or negative', () => {
    expect(parseApprovedParams({ page: '0' }).page).toBe(1)
    expect(parseApprovedParams({ page: '-1' }).page).toBe(1)
  })

  it('clamps pageSize: below minimum → 25', () => {
    expect(parseApprovedParams({ page_size: '5' }).pageSize).toBe(25)
  })

  it('accepts valid pageSize 25', () => {
    expect(parseApprovedParams({ page_size: '25' }).pageSize).toBe(25)
  })

  it('accepts valid pageSize 50', () => {
    expect(parseApprovedParams({ page_size: '50' }).pageSize).toBe(50)
  })

  it('clamps pageSize: above maximum → 100', () => {
    expect(parseApprovedParams({ page_size: '200' }).pageSize).toBe(100)
  })

  it('accepts valid sort columns', () => {
    expect(parseApprovedParams({ sort: 'company_name' }).sort).toBe('company_name')
    expect(parseApprovedParams({ sort: 'evaluated_at' }).sort).toBe('evaluated_at')
    expect(parseApprovedParams({ sort: 'posted_at' }).sort).toBe('posted_at')
  })

  it('falls back to ats_score for unknown sort column', () => {
    expect(parseApprovedParams({ sort: 'invalid_col' }).sort).toBe('ats_score')
  })

  it('accepts asc dir', () => {
    expect(parseApprovedParams({ dir: 'asc' }).dir).toBe('asc')
  })

  it('defaults to desc for unknown dir', () => {
    expect(parseApprovedParams({ dir: 'bad' }).dir).toBe('desc')
  })

  it('passes filter strings through unchanged', () => {
    const r = parseApprovedParams({
      search: 'engineer',
      source: 'LinkedIn',
      decision: 'QUALIFIED',
      eval_from: '2026-01-01',
      eval_to: '2026-06-01',
      posted_from: '2026-02-01',
      posted_to: '2026-05-01',
    })
    expect(r.filters.search).toBe('engineer')
    expect(r.filters.source).toBe('LinkedIn')
    expect(r.filters.decision).toBe('QUALIFIED')
    expect(r.filters.evaluatedFrom).toBe('2026-01-01')
    expect(r.filters.evaluatedTo).toBe('2026-06-01')
    expect(r.filters.postedFrom).toBe('2026-02-01')
    expect(r.filters.postedTo).toBe('2026-05-01')
  })

  it('omits undefined filters from the filters object', () => {
    const r = parseApprovedParams({ decision: 'AMBIGUOUS' })
    expect(r.filters.decision).toBe('AMBIGUOUS')
    expect('search' in r.filters).toBe(false)
  })

  it('handles array searchParam values by taking first element', () => {
    expect(parseApprovedParams({ source: ['LinkedIn', 'Indeed'] }).filters.source).toBe('LinkedIn')
  })

  it('passes stage filter through unchanged', () => {
    expect(parseApprovedParams({ stage: 'applied' }).filters.stage).toBe('applied')
  })

  it('omits stage from filters when not provided', () => {
    const r = parseApprovedParams({ decision: 'QUALIFIED' })
    expect('stage' in r.filters).toBe(false)
  })
})
