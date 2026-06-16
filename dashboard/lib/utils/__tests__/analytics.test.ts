import { describe, it, expect } from 'vitest'
import {
  computeOverviewStats,
  computeJobsPerDay,
  computeScoreDistribution,
  computeDimensionAverages,
  computeTopMissingSkills,
  computeTopCompanies,
} from '../analytics'

// ── Fixtures ──────────────────────────────────────────────────────────────────

const makeJob = (overrides: Partial<{
  company_name: string | null
  date_added: string | null
  prefilter_decision: string
  agent_status: string
  final_bucket: string | null
  latest_ats_score: number | null
  prefilter_reasons: { reason_code: string; reason_text: string }[] | null
}> = {}) => ({
  id: crypto.randomUUID(),
  company_name: 'Acme',
  date_added: '2026-05-15T10:00:00Z',
  prefilter_decision: 'pass',
  agent_status: 'pending',
  final_bucket: null,
  latest_ats_score: null,
  prefilter_reasons: null,
  ...overrides,
})

const makeEval = (overrides: Partial<{
  ats_score: number
  decision: string
  tech_stack_score: number | null
  seniority_score: number | null
  domain_score: number | null
  clearance_score: number | null
  overall_fit_score: number | null
  missing_required_skills: string[] | null
}> = {}) => ({
  job_id: crypto.randomUUID(),
  ats_score: 75,
  decision: 'QUALIFIED',
  tech_stack_score: 80,
  seniority_score: 70,
  domain_score: 75,
  clearance_score: 60,
  overall_fit_score: 72,
  missing_required_skills: null,
  ...overrides,
})

// ── computeOverviewStats ──────────────────────────────────────────────────────

const OVERVIEW_JOBS = [
  makeJob({ prefilter_decision: 'pass',    agent_status: 'evaluated', final_bucket: 'QUALIFIED',    latest_ats_score: 85 }),
  makeJob({ prefilter_decision: 'pass',    agent_status: 'evaluated', final_bucket: 'AMBIGUOUS',    latest_ats_score: 60 }),
  makeJob({ prefilter_decision: 'ambiguous',agent_status: 'pending',  final_bucket: null,           latest_ats_score: null }),
  makeJob({ prefilter_decision: 'discard', agent_status: 'skipped',   final_bucket: 'DISQUALIFIED', latest_ats_score: null }),
]

describe('computeOverviewStats', () => {
  it('total is all jobs',        () => expect(computeOverviewStats(OVERVIEW_JOBS).total).toBe(4))
  it('passRate is pass + ambiguous as pct of total', () =>
    expect(computeOverviewStats(OVERVIEW_JOBS).passRate).toBe(75))
  it('evaluatedCount',           () => expect(computeOverviewStats(OVERVIEW_JOBS).evaluatedCount).toBe(2))
  it('qualifiedCount',           () => expect(computeOverviewStats(OVERVIEW_JOBS).qualifiedCount).toBe(1))
  it('ambiguousCount',           () => expect(computeOverviewStats(OVERVIEW_JOBS).ambiguousCount).toBe(1))
  it('avgAtsScore averages non-null scores', () =>
    expect(computeOverviewStats(OVERVIEW_JOBS).avgAtsScore).toBe(72.5))
  it('avgAtsScore is null when no scores',  () =>
    expect(computeOverviewStats([makeJob()]).avgAtsScore).toBeNull())
  it('zero jobs returns zeroed stats', () => {
    const s = computeOverviewStats([])
    expect(s.total).toBe(0)
    expect(s.passRate).toBe(0)
    expect(s.avgAtsScore).toBeNull()
  })
})

// ── computeJobsPerDay ─────────────────────────────────────────────────────────

describe('computeJobsPerDay', () => {
  it('groups jobs by date', () => {
    const jobs = [
      makeJob({ date_added: '2026-05-01T08:00:00Z' }),
      makeJob({ date_added: '2026-05-01T18:00:00Z' }),
      makeJob({ date_added: '2026-05-03T10:00:00Z' }),
    ]
    const result = computeJobsPerDay(jobs)
    expect(result.find(d => d.date === '2026-05-01')?.count).toBe(2)
    expect(result.find(d => d.date === '2026-05-03')?.count).toBe(1)
  })

  it('sorted ascending by date', () => {
    const jobs = [
      makeJob({ date_added: '2026-05-10T00:00:00Z' }),
      makeJob({ date_added: '2026-05-01T00:00:00Z' }),
    ]
    const result = computeJobsPerDay(jobs)
    expect(result[0].date).toBe('2026-05-01')
  })

  it('null date_added jobs are excluded', () => {
    const jobs = [makeJob({ date_added: null }), makeJob({ date_added: '2026-05-01T00:00:00Z' })]
    expect(computeJobsPerDay(jobs)).toHaveLength(1)
  })

  it('empty input returns empty', () =>
    expect(computeJobsPerDay([])).toEqual([]))
})

// ── computeScoreDistribution ──────────────────────────────────────────────────

describe('computeScoreDistribution', () => {
  it('buckets scores into 20-point ranges', () => {
    const evals = [
      makeEval({ ats_score: 85, decision: 'QUALIFIED' }),
      makeEval({ ats_score: 82, decision: 'QUALIFIED' }),
      makeEval({ ats_score: 55, decision: 'AMBIGUOUS' }),
      makeEval({ ats_score: 30, decision: 'DISQUALIFIED' }),
    ]
    const result = computeScoreDistribution(evals)
    expect(result.find(r => r.range === '80–100')?.QUALIFIED).toBe(2)
    expect(result.find(r => r.range === '40–59')?.AMBIGUOUS).toBe(1)
    expect(result.find(r => r.range === '20–39')?.DISQUALIFIED).toBe(1)
  })

  it('always returns all 5 buckets even with no data', () => {
    expect(computeScoreDistribution([])).toHaveLength(5)
  })

  it('buckets are sorted low to high', () => {
    const ranges = computeScoreDistribution([]).map(r => r.range)
    expect(ranges[0]).toBe('0–19')
    expect(ranges[4]).toBe('80–100')
  })
})

// ── computeDimensionAverages ──────────────────────────────────────────────────

describe('computeDimensionAverages', () => {
  it('averages each dimension', () => {
    const evals = [
      makeEval({ tech_stack_score: 80, seniority_score: 60, domain_score: 70, clearance_score: 50, overall_fit_score: 65 }),
      makeEval({ tech_stack_score: 60, seniority_score: 80, domain_score: 90, clearance_score: 70, overall_fit_score: 75 }),
    ]
    const result = computeDimensionAverages(evals)
    expect(result.find(d => d.dimension === 'Tech Stack')?.avg).toBe(70)
    expect(result.find(d => d.dimension === 'Seniority')?.avg).toBe(70)
    expect(result.find(d => d.dimension === 'Domain')?.avg).toBe(80)
  })

  it('null scores are excluded from average', () => {
    const evals = [
      makeEval({ tech_stack_score: 80, seniority_score: null }),
      makeEval({ tech_stack_score: 60, seniority_score: null }),
    ]
    const result = computeDimensionAverages(evals)
    expect(result.find(d => d.dimension === 'Tech Stack')?.avg).toBe(70)
    expect(result.find(d => d.dimension === 'Seniority')?.avg).toBeNull()
  })

  it('returns all 5 dimensions', () =>
    expect(computeDimensionAverages([])).toHaveLength(5))
})

// ── computeTopMissingSkills ───────────────────────────────────────────────────

describe('computeTopMissingSkills', () => {
  it('counts skill occurrences across evals', () => {
    const evals = [
      makeEval({ missing_required_skills: ['Go', 'Kubernetes'] }),
      makeEval({ missing_required_skills: ['Go', 'Rust'] }),
      makeEval({ missing_required_skills: ['Kubernetes'] }),
    ]
    const result = computeTopMissingSkills(evals, 10)
    expect(result.find(s => s.skill === 'Go')?.count).toBe(2)
    expect(result.find(s => s.skill === 'Kubernetes')?.count).toBe(2)
    expect(result.find(s => s.skill === 'Rust')?.count).toBe(1)
  })

  it('sorted descending by count', () => {
    const evals = [
      makeEval({ missing_required_skills: ['Go', 'Go', 'Rust'] }),
    ]
    const result = computeTopMissingSkills(evals, 10)
    expect(result[0].skill).toBe('Go')
  })

  it('respects top-N limit', () => {
    const evals = [makeEval({ missing_required_skills: ['A', 'B', 'C', 'D', 'E'] })]
    expect(computeTopMissingSkills(evals, 3)).toHaveLength(3)
  })

  it('null missing_required_skills handled safely', () => {
    const evals = [makeEval({ missing_required_skills: null })]
    expect(computeTopMissingSkills(evals, 10)).toEqual([])
  })

  it('empty input returns empty', () =>
    expect(computeTopMissingSkills([], 10)).toEqual([]))
})

// ── computeTopCompanies ───────────────────────────────────────────────────────

describe('computeTopCompanies', () => {
  it('counts QUALIFIED jobs per company', () => {
    const jobs = [
      makeJob({ company_name: 'Acme',  final_bucket: 'QUALIFIED' }),
      makeJob({ company_name: 'Acme',  final_bucket: 'QUALIFIED' }),
      makeJob({ company_name: 'Beta',  final_bucket: 'QUALIFIED' }),
      makeJob({ company_name: 'Acme',  final_bucket: 'AMBIGUOUS' }),
      makeJob({ company_name: 'Delta', final_bucket: 'DISQUALIFIED' }),
    ]
    const result = computeTopCompanies(jobs, 10)
    expect(result.find(c => c.company === 'Acme')?.count).toBe(2)
    expect(result.find(c => c.company === 'Beta')?.count).toBe(1)
    expect(result.find(c => c.company === 'Delta')).toBeUndefined()
  })

  it('sorted descending by count', () => {
    const jobs = [
      makeJob({ company_name: 'Beta', final_bucket: 'QUALIFIED' }),
      makeJob({ company_name: 'Acme', final_bucket: 'QUALIFIED' }),
      makeJob({ company_name: 'Acme', final_bucket: 'QUALIFIED' }),
    ]
    expect(computeTopCompanies(jobs, 10)[0].company).toBe('Acme')
  })

  it('respects top-N limit', () => {
    const jobs = ['A','B','C','D'].map(c => makeJob({ company_name: c, final_bucket: 'QUALIFIED' }))
    expect(computeTopCompanies(jobs, 2)).toHaveLength(2)
  })

  it('null company_name excluded', () => {
    const jobs = [makeJob({ company_name: null, final_bucket: 'QUALIFIED' })]
    expect(computeTopCompanies(jobs, 10)).toEqual([])
  })

  it('empty input returns empty', () =>
    expect(computeTopCompanies([], 10)).toEqual([]))
})
