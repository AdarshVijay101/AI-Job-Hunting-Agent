import { describe, it, expect } from 'vitest'
import { filterRuns, sortRuns } from '../runs'

const makeRun = (overrides: Partial<{
  status: string
  run_type: string
  started_at: string
  completed_at: string | null
  input_count: number
  evaluated_count: number
  qualified_count: number
  error_count: number
}> = {}) => ({
  id: crypto.randomUUID(),
  run_type: 'scheduled',
  model_name: 'claude-opus-4',
  status: 'completed',
  input_count: 10,
  evaluated_count: 8,
  qualified_count: 3,
  ambiguous_count: 2,
  disqualified_count: 3,
  error_count: 0,
  error_message: null,
  started_at: '2026-05-15T10:00:00Z',
  completed_at: '2026-05-15T10:05:00Z',
  ...overrides,
})

const RUNS = [
  makeRun({ status: 'completed', run_type: 'scheduled', started_at: '2026-05-01T10:00:00Z', input_count: 20, evaluated_count: 18, qualified_count: 5,  error_count: 0, completed_at: '2026-05-01T10:10:00Z' }),
  makeRun({ status: 'completed', run_type: 'manual',    started_at: '2026-05-10T10:00:00Z', input_count: 5,  evaluated_count: 5,  qualified_count: 2,  error_count: 0, completed_at: '2026-05-10T10:02:00Z' }),
  makeRun({ status: 'failed',    run_type: 'scheduled', started_at: '2026-05-20T10:00:00Z', input_count: 15, evaluated_count: 0,  qualified_count: 0,  error_count: 3, completed_at: null }),
  makeRun({ status: 'started',   run_type: 'reprocess', started_at: '2026-06-01T10:00:00Z', input_count: 30, evaluated_count: 0,  qualified_count: 0,  error_count: 0, completed_at: null }),
]

describe('filterRuns', () => {
  it('no filters returns all runs', () =>
    expect(filterRuns(RUNS, {})).toHaveLength(4))

  it('filters by status', () =>
    expect(filterRuns(RUNS, { status: 'completed' })).toHaveLength(2))

  it('empty status returns all', () =>
    expect(filterRuns(RUNS, { status: '' })).toHaveLength(4))

  it('filters by run_type', () =>
    expect(filterRuns(RUNS, { runType: 'scheduled' })).toHaveLength(2))

  it('dateFrom filters by started_at', () =>
    expect(filterRuns(RUNS, { dateFrom: '2026-05-10' })).toHaveLength(3))

  it('dateTo filters by started_at', () =>
    expect(filterRuns(RUNS, { dateTo: '2026-05-10' })).toHaveLength(2))

  it('status + date compose (AND)', () => {
    const result = filterRuns(RUNS, { status: 'completed', dateFrom: '2026-05-05' })
    expect(result).toHaveLength(1)
  })

  it('empty input returns empty', () =>
    expect(filterRuns([], { status: 'completed' })).toEqual([]))
})

const SORT_RUNS = [
  makeRun({ started_at: '2026-05-01T10:00:00Z', completed_at: '2026-05-01T10:10:00Z', input_count: 20, evaluated_count: 18, qualified_count: 5,  error_count: 2 }),
  makeRun({ started_at: '2026-05-20T10:00:00Z', completed_at: null,                    input_count: 5,  evaluated_count: 0,  qualified_count: 0,  error_count: 0 }),
  makeRun({ started_at: '2026-05-10T10:00:00Z', completed_at: '2026-05-10T10:02:00Z', input_count: 10, evaluated_count: 8,  qualified_count: 3,  error_count: 1 }),
]

describe('sortRuns', () => {
  it('sorts by started_at desc (newest first)', () => {
    const result = sortRuns(SORT_RUNS, 'started_at', 'desc')
    expect(result[0].started_at).toBe('2026-05-20T10:00:00Z')
  })

  it('sorts by started_at asc', () => {
    const result = sortRuns(SORT_RUNS, 'started_at', 'asc')
    expect(result[0].started_at).toBe('2026-05-01T10:00:00Z')
  })

  it('sorts by input_count desc', () => {
    const result = sortRuns(SORT_RUNS, 'input_count', 'desc')
    expect(result[0].input_count).toBe(20)
  })

  it('sorts by evaluated_count desc', () => {
    const result = sortRuns(SORT_RUNS, 'evaluated_count', 'desc')
    expect(result[0].evaluated_count).toBe(18)
  })

  it('sorts by duration desc — null completedAt sorts last', () => {
    const result = sortRuns(SORT_RUNS, 'duration', 'desc')
    expect(result[0].completed_at).toBe('2026-05-01T10:10:00Z')
    expect(result[result.length - 1].completed_at).toBeNull()
  })

  it('does not mutate the original array', () => {
    const copy = [...SORT_RUNS]
    sortRuns(SORT_RUNS, 'started_at', 'desc')
    expect(SORT_RUNS).toEqual(copy)
  })

  it('empty input returns empty', () =>
    expect(sortRuns([], 'started_at', 'desc')).toEqual([]))
})
