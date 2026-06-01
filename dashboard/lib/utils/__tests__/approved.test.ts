import { describe, it, expect } from 'vitest'
import { filterApprovedJobs, sortApprovedJobs } from '../approved'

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

  it('evaluatedFrom includes jobs on or after the date', () => {
    const result = filterApprovedJobs(JOBS, { evaluatedFrom: '2026-05-15' })
    expect(result).toHaveLength(3)
  })

  it('evaluatedTo includes jobs on or before the date', () => {
    const result = filterApprovedJobs(JOBS, { evaluatedTo: '2026-05-15' })
    expect(result).toHaveLength(2)
  })

  it('evaluatedFrom and evaluatedTo combined is a window', () => {
    const result = filterApprovedJobs(JOBS, { evaluatedFrom: '2026-05-10', evaluatedTo: '2026-05-20' })
    expect(result).toHaveLength(2)
  })

  it('source + evaluated date filters compose (AND)', () => {
    const result = filterApprovedJobs(JOBS, { source: 'LinkedIn', evaluatedFrom: '2026-05-10' })
    expect(result).toHaveLength(1)
  })

  it('null evaluated_at jobs are excluded when evaluatedFrom filter is active', () => {
    const jobs = [makeJob('LinkedIn', null), ...JOBS]
    const result = filterApprovedJobs(jobs, { evaluatedFrom: '2026-05-01' })
    expect(result).toHaveLength(4)
  })

  it('null evaluated_at jobs are kept when no date filter', () => {
    const jobs = [makeJob('LinkedIn', null), ...JOBS]
    expect(filterApprovedJobs(jobs, {})).toHaveLength(5)
  })

  it('postedFrom filters by posted_at', () => {
    const jobs = [
      { ...JOBS[0], posted_at: '2026-04-01T00:00:00Z' },
      { ...JOBS[1], posted_at: '2026-04-20T00:00:00Z' },
      { ...JOBS[2], posted_at: null },
    ]
    const result = filterApprovedJobs(jobs, { postedFrom: '2026-04-15' })
    expect(result).toHaveLength(1)
  })

  it('null posted_at excluded when postedFrom filter active', () => {
    const jobs = [
      { ...JOBS[0], posted_at: '2026-04-01T00:00:00Z' },
      { ...JOBS[1], posted_at: null },
    ]
    expect(filterApprovedJobs(jobs, { postedFrom: '2026-04-01' })).toHaveLength(1)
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

  it('search filters by company_name (partial, case-insensitive)', () => {
    const jobs = [
      makeJob('LinkedIn', null, 'QUALIFIED'),
      { ...makeJob('LinkedIn', null, 'QUALIFIED'), company_name: 'Beta Corp', job_title: 'Manager' },
    ]
    expect(filterApprovedJobs(jobs, { search: 'acme' })).toHaveLength(1)
  })

  it('search filters by job_title (partial, case-insensitive)', () => {
    const jobs = [
      makeJob('LinkedIn', null, 'QUALIFIED'),
      { ...makeJob('LinkedIn', null, 'QUALIFIED'), company_name: 'Beta Corp', job_title: 'Manager' },
    ]
    expect(filterApprovedJobs(jobs, { search: 'manager' })).toHaveLength(1)
  })

  it('empty search string returns all jobs', () =>
    expect(filterApprovedJobs(JOBS, { search: '' })).toHaveLength(4))

  it('search composes with other filters (AND)', () => {
    const jobs = [
      makeJob('LinkedIn', '2026-05-01T00:00:00Z', 'QUALIFIED'),
      { ...makeJob('Indeed', '2026-05-01T00:00:00Z', 'QUALIFIED'), company_name: 'Beta Corp', job_title: 'Manager' },
    ]
    const result = filterApprovedJobs(jobs, { search: 'acme', source: 'LinkedIn' })
    expect(result).toHaveLength(1)
  })
})

const SORT_JOBS = [
  { ...JOBS[0], company_name: 'Zebra',  job_title: 'Manager',   ats_score: 60, decision: 'QUALIFIED',  evaluated_at: '2026-05-01T00:00:00Z' },
  { ...JOBS[1], company_name: 'Acme',   job_title: 'Engineer',  ats_score: 90, decision: 'QUALIFIED',  evaluated_at: '2026-05-20T00:00:00Z' },
  { ...JOBS[2], company_name: 'Mirage', job_title: 'Analyst',   ats_score: 75, decision: 'AMBIGUOUS',  evaluated_at: '2026-05-10T00:00:00Z' },
]

describe('sortApprovedJobs', () => {
  it('sorts by ats_score desc', () => {
    const result = sortApprovedJobs(SORT_JOBS, 'ats_score', 'desc')
    expect(result.map(j => j.ats_score)).toEqual([90, 75, 60])
  })

  it('sorts by ats_score asc', () => {
    const result = sortApprovedJobs(SORT_JOBS, 'ats_score', 'asc')
    expect(result.map(j => j.ats_score)).toEqual([60, 75, 90])
  })

  it('sorts by company_name asc (case-insensitive)', () => {
    const result = sortApprovedJobs(SORT_JOBS, 'company_name', 'asc')
    expect(result.map(j => j.company_name)).toEqual(['Acme', 'Mirage', 'Zebra'])
  })

  it('sorts by company_name desc', () => {
    const result = sortApprovedJobs(SORT_JOBS, 'company_name', 'desc')
    expect(result.map(j => j.company_name)).toEqual(['Zebra', 'Mirage', 'Acme'])
  })

  it('sorts by job_title asc', () => {
    const result = sortApprovedJobs(SORT_JOBS, 'job_title', 'asc')
    expect(result.map(j => j.job_title)).toEqual(['Analyst', 'Engineer', 'Manager'])
  })

  it('sorts by decision: QUALIFIED before AMBIGUOUS', () => {
    const result = sortApprovedJobs(SORT_JOBS, 'decision', 'asc')
    expect(result[result.length - 1].decision).toBe('AMBIGUOUS')
  })

  it('sorts by evaluated_at desc (newest first)', () => {
    const result = sortApprovedJobs(SORT_JOBS, 'evaluated_at', 'desc')
    expect(result[0].evaluated_at).toBe('2026-05-20T00:00:00Z')
  })

  it('does not mutate the original array', () => {
    const copy = [...SORT_JOBS]
    sortApprovedJobs(SORT_JOBS, 'ats_score', 'desc')
    expect(SORT_JOBS).toEqual(copy)
  })

  it('empty input returns empty', () =>
    expect(sortApprovedJobs([], 'ats_score', 'desc')).toEqual([]))
})
