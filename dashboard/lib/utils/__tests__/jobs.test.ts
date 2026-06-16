import { describe, it, expect } from 'vitest'
import { filterAllJobs, sortAllJobs } from '../jobs'

const makeJob = (
  overrides: Partial<{
    source: string
    company_name: string
    job_title: string
    posted_at: string | null
    date_added: string | null
    prefilter_decision: string
    agent_status: string
    final_bucket: string | null
    latest_ats_score: number | null
  }> = {}
) => ({
  id: crypto.randomUUID(),
  source: 'LinkedIn',
  company_name: 'Acme',
  job_title: 'Engineer',
  location: 'Remote',
  listing_link: 'https://example.com',
  posted_at: null,
  date_added: '2026-05-15T10:00:00Z',
  prefilter_decision: 'pass',
  agent_status: 'pending',
  final_bucket: null,
  latest_ats_score: null,
  latest_evaluated_at: null,
  prefilter_reasons: null,
  disqualifier_flags: null,
  jd: null,
  evaluation_id: null,
  tech_stack_score: null,
  seniority_score: null,
  domain_score: null,
  clearance_score: null,
  overall_fit_score: null,
  reasoning_summary: null,
  top_strengths: null,
  top_gaps: null,
  missing_required_skills: null,
  risk_flags: null,
  hard_gate_found: null,
  ...overrides,
})

const JOBS = [
  makeJob({ source: 'LinkedIn',   company_name: 'Acme',    prefilter_decision: 'pass',    agent_status: 'evaluated', final_bucket: 'QUALIFIED',  latest_ats_score: 85, date_added: '2026-05-01T00:00:00Z' }),
  makeJob({ source: 'LinkedIn',   company_name: 'Beta',    prefilter_decision: 'pass',    agent_status: 'pending',   final_bucket: null,         latest_ats_score: null, date_added: '2026-05-10T00:00:00Z' }),
  makeJob({ source: 'Indeed',     company_name: 'Cascade', prefilter_decision: 'ambiguous',agent_status: 'pending',  final_bucket: null,         latest_ats_score: null, date_added: '2026-05-20T00:00:00Z' }),
  makeJob({ source: 'Greenhouse', company_name: 'Delta',   prefilter_decision: 'discard', agent_status: 'skipped',   final_bucket: 'DISQUALIFIED', latest_ats_score: null, date_added: '2026-06-01T00:00:00Z' }),
]

describe('filterAllJobs', () => {
  it('no filters returns all jobs', () =>
    expect(filterAllJobs(JOBS, {})).toHaveLength(4))

  it('filters by source', () =>
    expect(filterAllJobs(JOBS, { source: 'LinkedIn' })).toHaveLength(2))

  it('empty source returns all', () =>
    expect(filterAllJobs(JOBS, { source: '' })).toHaveLength(4))

  it('filters by prefilterDecision', () =>
    expect(filterAllJobs(JOBS, { prefilterDecision: 'discard' })).toHaveLength(1))

  it('filters by finalBucket', () =>
    expect(filterAllJobs(JOBS, { finalBucket: 'QUALIFIED' })).toHaveLength(1))

  it('null final_bucket matches empty finalBucket filter', () =>
    expect(filterAllJobs(JOBS, { finalBucket: '' })).toHaveLength(4))

  it('company search is case-insensitive partial match on company_name', () =>
    expect(filterAllJobs(JOBS, { company: 'ac' })).toHaveLength(1))

  it('company search matches anywhere in company_name', () =>
    expect(filterAllJobs(JOBS, { company: 'eta' })).toHaveLength(1))

  it('company search also matches job_title (partial, case-insensitive)', () => {
    const jobs = [makeJob({ company_name: 'Acme', job_title: 'Frontend Engineer' })]
    expect(filterAllJobs(jobs, { company: 'frontend' })).toHaveLength(1)
  })

  it('company search returns empty when neither company_name nor job_title matches', () =>
    expect(filterAllJobs(JOBS, { company: 'xyz123' })).toHaveLength(0))

  it('addedFrom filters by date_added', () => {
    const result = filterAllJobs(JOBS, { addedFrom: '2026-05-10' })
    expect(result).toHaveLength(3)
  })

  it('addedTo filters by date_added', () => {
    const result = filterAllJobs(JOBS, { addedTo: '2026-05-10' })
    expect(result).toHaveLength(2)
  })

  it('all filters compose (AND)', () => {
    const result = filterAllJobs(JOBS, { source: 'LinkedIn', prefilterDecision: 'pass', addedFrom: '2026-05-05' })
    expect(result).toHaveLength(1)
    expect(result[0].company_name).toBe('Beta')
  })

  it('null date_added excluded when addedFrom filter active', () => {
    const jobs = [makeJob({ date_added: null }), ...JOBS]
    expect(filterAllJobs(jobs, { addedFrom: '2026-05-01' })).toHaveLength(4)
  })

  it('postedFrom filters by posted_at', () => {
    const jobs = [
      makeJob({ posted_at: '2026-04-01T00:00:00Z' }),
      makeJob({ posted_at: '2026-04-20T00:00:00Z' }),
      makeJob({ posted_at: null }),
    ]
    expect(filterAllJobs(jobs, { postedFrom: '2026-04-15' })).toHaveLength(1)
  })

  it('null posted_at excluded when postedFrom filter active', () => {
    const jobs = [makeJob({ posted_at: '2026-04-01T00:00:00Z' }), makeJob({ posted_at: null })]
    expect(filterAllJobs(jobs, { postedFrom: '2026-04-01' })).toHaveLength(1)
  })

  it('filters by agentStatus', () =>
    expect(filterAllJobs(JOBS, { agentStatus: 'evaluated' })).toHaveLength(1))

  it('empty agentStatus returns all', () =>
    expect(filterAllJobs(JOBS, { agentStatus: '' })).toHaveLength(4))

  it('agentStatus composes with other filters', () => {
    const result = filterAllJobs(JOBS, { agentStatus: 'pending', source: 'LinkedIn' })
    expect(result).toHaveLength(1)
    expect(result[0].company_name).toBe('Beta')
  })

  it('empty input returns empty', () =>
    expect(filterAllJobs([], { source: 'LinkedIn' })).toEqual([]))
})

const SORT_JOBS = [
  makeJob({ company_name: 'Zebra',   job_title: 'Manager',  latest_ats_score: 60,  prefilter_decision: 'pass',    final_bucket: 'QUALIFIED',    date_added: '2026-05-01T00:00:00Z' }),
  makeJob({ company_name: 'Acme',    job_title: 'Engineer', latest_ats_score: 90,  prefilter_decision: 'discard', final_bucket: 'DISQUALIFIED', date_added: '2026-05-20T00:00:00Z' }),
  makeJob({ company_name: 'Mirage',  job_title: 'Analyst',  latest_ats_score: null,prefilter_decision: 'ambiguous',final_bucket: null,           date_added: '2026-05-10T00:00:00Z' }),
]

describe('sortAllJobs', () => {
  it('sorts by company_name asc', () => {
    const result = sortAllJobs(SORT_JOBS, 'company_name', 'asc')
    expect(result.map(j => j.company_name)).toEqual(['Acme', 'Mirage', 'Zebra'])
  })

  it('sorts by company_name desc', () => {
    const result = sortAllJobs(SORT_JOBS, 'company_name', 'desc')
    expect(result.map(j => j.company_name)).toEqual(['Zebra', 'Mirage', 'Acme'])
  })

  it('sorts by job_title asc', () => {
    const result = sortAllJobs(SORT_JOBS, 'job_title', 'asc')
    expect(result.map(j => j.job_title)).toEqual(['Analyst', 'Engineer', 'Manager'])
  })

  it('sorts by latest_ats_score desc (nulls last)', () => {
    const result = sortAllJobs(SORT_JOBS, 'latest_ats_score', 'desc')
    expect(result[0].latest_ats_score).toBe(90)
    expect(result[result.length - 1].latest_ats_score).toBeNull()
  })

  it('sorts by date_added desc (newest first)', () => {
    const result = sortAllJobs(SORT_JOBS, 'date_added', 'desc')
    expect(result[0].date_added).toBe('2026-05-20T00:00:00Z')
  })

  it('sorts by prefilter_decision asc', () => {
    const result = sortAllJobs(SORT_JOBS, 'prefilter_decision', 'asc')
    expect(result.map(j => j.prefilter_decision)).toEqual(['ambiguous', 'discard', 'pass'])
  })

  it('does not mutate the original array', () => {
    const copy = [...SORT_JOBS]
    sortAllJobs(SORT_JOBS, 'company_name', 'asc')
    expect(SORT_JOBS).toEqual(copy)
  })

  it('empty input returns empty', () =>
    expect(sortAllJobs([], 'company_name', 'asc')).toEqual([]))
})
