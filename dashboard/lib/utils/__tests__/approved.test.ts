import { describe, it, expect } from 'vitest'
import { filterApprovedJobs } from '../approved'

const makeJob = (source: string, evaluated_at: string | null, decision = 'QUALIFIED') => ({
  job_id: crypto.randomUUID(),
  source,
  company_name: 'Acme',
  job_title: 'Engineer',
  location: 'Remote',
  listing_link: 'https://example.com',
  posted_at: null,
  final_bucket: decision,
  latest_ats_score: 80,
  latest_evaluated_at: evaluated_at,
  is_bookmarked: false,
  notes: null,
  evaluation_id: crypto.randomUUID(),
  ats_score: 80,
  decision,
  confidence: null,
  tech_stack_score: 80,
  seniority_score: 80,
  domain_score: 80,
  clearance_score: 80,
  overall_fit_score: 80,
  reasoning_summary: null,
  recommendation: null,
  top_strengths: null,
  top_gaps: null,
  matched_required_skills: null,
  missing_required_skills: null,
  hard_gate_found: false,
  risk_flags: null,
  evaluated_at,
  jd: null,
})

const JOBS = [
  makeJob('LinkedIn',  '2026-05-01T10:00:00Z', 'QUALIFIED'),
  makeJob('LinkedIn',  '2026-05-15T10:00:00Z', 'QUALIFIED'),
  makeJob('Indeed',    '2026-05-20T10:00:00Z', 'AMBIGUOUS'),
  makeJob('Greenhouse','2026-06-01T10:00:00Z', 'QUALIFIED'),
]

describe('filterApprovedJobs', () => {
  it('no filters returns all jobs', () =>
    expect(filterApprovedJobs(JOBS, {})).toHaveLength(4))

  it('empty source string returns all jobs', () =>
    expect(filterApprovedJobs(JOBS, { source: '' })).toHaveLength(4))

  it('filters by exact source', () =>
    expect(filterApprovedJobs(JOBS, { source: 'LinkedIn' })).toHaveLength(2))

  it('unknown source returns empty', () =>
    expect(filterApprovedJobs(JOBS, { source: 'Monster' })).toHaveLength(0))

  it('dateFrom includes jobs on or after the date', () => {
    const result = filterApprovedJobs(JOBS, { dateFrom: '2026-05-15' })
    expect(result).toHaveLength(3)
  })

  it('dateTo includes jobs on or before the date', () => {
    const result = filterApprovedJobs(JOBS, { dateTo: '2026-05-15' })
    expect(result).toHaveLength(2)
  })

  it('dateFrom and dateTo combined is a window', () => {
    const result = filterApprovedJobs(JOBS, { dateFrom: '2026-05-10', dateTo: '2026-05-20' })
    expect(result).toHaveLength(2)
  })

  it('source + date filters compose (AND)', () => {
    const result = filterApprovedJobs(JOBS, { source: 'LinkedIn', dateFrom: '2026-05-10' })
    expect(result).toHaveLength(1)
  })

  it('null evaluated_at jobs are excluded when date filter is active', () => {
    const jobs = [makeJob('LinkedIn', null), ...JOBS]
    const result = filterApprovedJobs(jobs, { dateFrom: '2026-05-01' })
    expect(result).toHaveLength(4)
  })

  it('null evaluated_at jobs are kept when no date filter', () => {
    const jobs = [makeJob('LinkedIn', null), ...JOBS]
    expect(filterApprovedJobs(jobs, {})).toHaveLength(5)
  })

  it('filters by decision', () =>
    expect(filterApprovedJobs(JOBS, { decision: 'AMBIGUOUS' })).toHaveLength(1))

  it('empty decision string returns all jobs', () =>
    expect(filterApprovedJobs(JOBS, { decision: '' })).toHaveLength(4))

  it('decision + source compose (AND)', () => {
    const result = filterApprovedJobs(JOBS, { decision: 'QUALIFIED', source: 'LinkedIn' })
    expect(result).toHaveLength(2)
  })

  it('empty input returns empty', () =>
    expect(filterApprovedJobs([], { source: 'LinkedIn' })).toEqual([]))
})
