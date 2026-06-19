import { describe, it, expect } from 'vitest'
import { parseJobsParams } from '../jobs'

describe('parseJobsParams', () => {
  it('returns defaults when called with empty object', () => {
    const r = parseJobsParams({})
    expect(r.page).toBe(1)
    expect(r.pageSize).toBe(25)
    expect(r.sort).toBe('date_added')
    expect(r.dir).toBe('desc')
    expect(r.filters).toEqual({})
  })

  it('coerces page string to number', () => {
    expect(parseJobsParams({ page: '3' }).page).toBe(3)
  })

  it('defaults page to 1 when non-numeric', () => {
    expect(parseJobsParams({ page: 'abc' }).page).toBe(1)
  })

  it('defaults page to 1 when zero or negative', () => {
    expect(parseJobsParams({ page: '0' }).page).toBe(1)
    expect(parseJobsParams({ page: '-5' }).page).toBe(1)
  })

  it('clamps pageSize: below minimum → 25', () => {
    expect(parseJobsParams({ page_size: '15' }).pageSize).toBe(25)
  })

  it('accepts valid pageSize 25', () => {
    expect(parseJobsParams({ page_size: '25' }).pageSize).toBe(25)
  })

  it('accepts valid pageSize 50', () => {
    expect(parseJobsParams({ page_size: '50' }).pageSize).toBe(50)
  })

  it('accepts valid pageSize 100', () => {
    expect(parseJobsParams({ page_size: '100' }).pageSize).toBe(100)
  })

  it('clamps pageSize: above maximum → 100', () => {
    expect(parseJobsParams({ page_size: '999' }).pageSize).toBe(100)
  })

  it('accepts valid sort columns', () => {
    expect(parseJobsParams({ sort: 'company_name' }).sort).toBe('company_name')
    expect(parseJobsParams({ sort: 'latest_ats_score' }).sort).toBe('latest_ats_score')
    expect(parseJobsParams({ sort: 'posted_at' }).sort).toBe('posted_at')
  })

  it('falls back to date_added for unknown sort column', () => {
    expect(parseJobsParams({ sort: 'hacked_column; DROP TABLE jobs' }).sort).toBe('date_added')
  })

  it('accepts asc dir', () => {
    expect(parseJobsParams({ dir: 'asc' }).dir).toBe('asc')
  })

  it('accepts desc dir', () => {
    expect(parseJobsParams({ dir: 'desc' }).dir).toBe('desc')
  })

  it('defaults to desc for unknown dir', () => {
    expect(parseJobsParams({ dir: 'random' }).dir).toBe('desc')
  })

  it('passes filter strings through unchanged', () => {
    const r = parseJobsParams({
      search: 'Acme',
      source: 'LinkedIn',
      prefilter: 'pass',
      agent: 'evaluated',
      bucket: 'QUALIFIED',
      stage: 'applied',
      posted_from: '2026-01-01',
      posted_to: '2026-06-01',
      added_from: '2026-02-01',
      added_to: '2026-05-01',
    })
    expect(r.filters.search).toBe('Acme')
    expect(r.filters.source).toBe('LinkedIn')
    expect(r.filters.prefilterDecision).toBe('pass')
    expect(r.filters.agentStatus).toBe('evaluated')
    expect(r.filters.finalBucket).toBe('QUALIFIED')
    expect(r.filters.stage).toBe('applied')
    expect(r.filters.postedFrom).toBe('2026-01-01')
    expect(r.filters.postedTo).toBe('2026-06-01')
    expect(r.filters.addedFrom).toBe('2026-02-01')
    expect(r.filters.addedTo).toBe('2026-05-01')
  })

  it('omits undefined filters from the filters object', () => {
    const r = parseJobsParams({ source: 'Indeed' })
    expect(r.filters.source).toBe('Indeed')
    expect('company' in r.filters).toBe(false)
  })

  it('handles array searchParam values by taking first element', () => {
    expect(parseJobsParams({ source: ['LinkedIn', 'Indeed'] }).filters.source).toBe('LinkedIn')
  })
})
