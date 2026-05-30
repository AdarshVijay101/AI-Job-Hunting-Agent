export interface AgentRun {
  id: string
  run_type: string
  model_name: string | null
  status: string
  input_count: number
  evaluated_count: number
  qualified_count: number
  ambiguous_count: number
  disqualified_count: number
  error_count: number
  error_message: string | null
  started_at: string
  completed_at: string | null
}

export interface RunFilters {
  status?: string
  runType?: string
  dateFrom?: string
  dateTo?: string
}

export type RunSortColumn = 'started_at' | 'duration' | 'input_count' | 'evaluated_count' | 'qualified_count' | 'error_count'
export type RunSortDir = 'asc' | 'desc'

export function filterRuns(runs: AgentRun[], filters: RunFilters): AgentRun[] {
  const { status, runType, dateFrom, dateTo } = filters
  const hasDate = !!(dateFrom || dateTo)

  return runs.filter(run => {
    if (status  && status  !== run.status)   return false
    if (runType && runType !== run.run_type) return false

    if (hasDate) {
      const ts = run.started_at.slice(0, 10)
      if (dateFrom && ts < dateFrom) return false
      if (dateTo   && ts > dateTo)   return false
    }

    return true
  })
}

function durationMs(run: AgentRun): number {
  if (!run.completed_at) return -1
  return new Date(run.completed_at).getTime() - new Date(run.started_at).getTime()
}

export function sortRuns(runs: AgentRun[], column: RunSortColumn, dir: RunSortDir): AgentRun[] {
  return [...runs].sort((a, b) => {
    let cmp = 0

    if (column === 'duration') {
      cmp = durationMs(a) - durationMs(b)
    } else {
      cmp = (a[column] as number | string) > (b[column] as number | string) ? 1 : -1
    }

    return dir === 'asc' ? cmp : -cmp
  })
}
