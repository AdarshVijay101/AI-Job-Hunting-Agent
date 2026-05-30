import { describe, it, expect } from 'vitest'
import { computeFunnelStages, computePrefilterBreakdown } from '../funnel'

const makeJob = (
  prefilter_decision: string,
  agent_status: string,
  final_bucket: string | null,
  reasons: { reason_code: string; reason_text: string }[] = [],
) => ({ prefilter_decision, agent_status, final_bucket, prefilter_reasons: reasons })

const SAMPLE = [
  makeJob('pass',      'evaluated', 'QUALIFIED'),
  makeJob('pass',      'evaluated', 'QUALIFIED'),
  makeJob('ambiguous', 'pending',   null),
  makeJob('discard',   'skipped',   'DISQUALIFIED', [
    { reason_code: 'SPONSORSHIP_NOT_OFFERED', reason_text: '...' },
  ]),
]

describe('computeFunnelStages', () => {
  it('total fetched equals all jobs',          () => expect(computeFunnelStages(SAMPLE)[0].count).toBe(4))
  it('passed pre-filter is pass + ambiguous',  () => expect(computeFunnelStages(SAMPLE)[1].count).toBe(3))
  it('agent evaluated is evaluated count',     () => expect(computeFunnelStages(SAMPLE)[2].count).toBe(2))
  it('qualified is QUALIFIED count',           () => expect(computeFunnelStages(SAMPLE)[3].count).toBe(2))
  it('total fetched is always 100 pct',        () => expect(computeFunnelStages(SAMPLE)[0].pct).toBe(100))
  it('stage order is preserved',               () => {
    const labels = computeFunnelStages(SAMPLE).map(s => s.stage)
    expect(labels[0]).toBe('Total Fetched')
    expect(labels[3]).toBe('Qualified')
  })
  it('zero jobs returns all zero counts and pcts', () => {
    expect(computeFunnelStages([]).every(s => s.count === 0 && s.pct === 0)).toBe(true)
  })
})

describe('computePrefilterBreakdown', () => {
  it('counts reason codes across jobs', () => {
    const jobs = [
      makeJob('discard', 'skipped', 'DISQUALIFIED', [{ reason_code: 'SPONSORSHIP_NOT_OFFERED', reason_text: '' }]),
      makeJob('discard', 'skipped', 'DISQUALIFIED', [{ reason_code: 'SPONSORSHIP_NOT_OFFERED', reason_text: '' }]),
      makeJob('discard', 'skipped', 'DISQUALIFIED', [{ reason_code: 'ITAR_RESTRICTION',        reason_text: '' }]),
    ]
    const result = computePrefilterBreakdown(jobs)
    expect(result.find(r => r.code === 'SPONSORSHIP_NOT_OFFERED')?.count).toBe(2)
    expect(result.find(r => r.code === 'ITAR_RESTRICTION')?.count).toBe(1)
  })

  it('returns human-readable label for known codes', () => {
    const jobs = [makeJob('discard', 'skipped', 'DISQUALIFIED', [{ reason_code: 'ITAR_RESTRICTION', reason_text: '' }])]
    expect(computePrefilterBreakdown(jobs)[0].label).toBe('ITAR / export control')
  })

  it('falls back to raw code for unknown reason codes', () => {
    const jobs = [makeJob('discard', 'skipped', 'DISQUALIFIED', [{ reason_code: 'UNKNOWN_CODE', reason_text: '' }])]
    expect(computePrefilterBreakdown(jobs)[0].label).toBe('UNKNOWN_CODE')
  })

  it('sorted descending by count', () => {
    const jobs = [
      makeJob('discard', 'skipped', 'DISQUALIFIED', [{ reason_code: 'ITAR_RESTRICTION',        reason_text: '' }]),
      makeJob('discard', 'skipped', 'DISQUALIFIED', [{ reason_code: 'SPONSORSHIP_NOT_OFFERED', reason_text: '' }]),
      makeJob('discard', 'skipped', 'DISQUALIFIED', [{ reason_code: 'SPONSORSHIP_NOT_OFFERED', reason_text: '' }]),
    ]
    const result = computePrefilterBreakdown(jobs)
    expect(result[0].code).toBe('SPONSORSHIP_NOT_OFFERED')
    expect(result[0].count).toBe(2)
  })

  it('empty input returns empty array',        () => expect(computePrefilterBreakdown([])).toEqual([]))
  it('null prefilter_reasons handled safely',  () => {
    const jobs = [{ prefilter_decision: 'pass', agent_status: 'pending', final_bucket: null, prefilter_reasons: null }]
    expect(computePrefilterBreakdown(jobs as unknown as Parameters<typeof computePrefilterBreakdown>[0])).toEqual([])
  })
})
