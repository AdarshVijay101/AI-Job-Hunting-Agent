'use client'

import { useState, useMemo } from 'react'
import { Eye } from 'lucide-react'
import { Badge } from '@/components/ui/Badge'
import { EmptyState } from '@/components/ui/EmptyState'
import { Pagination } from '@/components/ui/Pagination'
import { SlidePanel } from '@/components/ui/SlidePanel'
import {
  filterRuns, sortRuns,
  type AgentRun, type RunFilters,
} from '@/lib/utils/runs'
import { formatDate, formatDuration } from '@/lib/utils/transforms'

interface Props {
  runs: AgentRun[]
}

const STATUS_OPTIONS   = ['started', 'completed', 'failed']
const RUN_TYPE_OPTIONS = ['scheduled', 'manual', 'reprocess']

function RunDetail({ run }: { run: AgentRun }) {
  const counts = [
    { label: 'Input',        value: run.input_count },
    { label: 'Evaluated',    value: run.evaluated_count },
    { label: 'Qualified',    value: run.qualified_count },
    { label: 'Ambiguous',    value: run.ambiguous_count },
    { label: 'Disqualified', value: run.disqualified_count },
    { label: 'Errors',       value: run.error_count },
  ]

  return (
    <div className="space-y-5">
      <div className="space-y-2">
        {counts.map(({ label, value }) => (
          <div key={label} className="flex gap-3">
            <span className="w-28 shrink-0 text-xs text-zinc-500">{label}</span>
            <span className={`text-xs tabular-nums ${label === 'Errors' && value > 0 ? 'text-red-600 dark:text-red-400' : label === 'Qualified' && value > 0 ? 'text-green-600 dark:text-green-400' : 'text-zinc-700 dark:text-zinc-200'}`}>
              {value}
            </span>
          </div>
        ))}
        <div className="flex gap-3">
          <span className="w-28 shrink-0 text-xs text-zinc-500">Duration</span>
          <span className="text-xs text-zinc-700 dark:text-zinc-200">{formatDuration(run.started_at, run.completed_at)}</span>
        </div>
      </div>

      {run.error_message && (
        <div>
          <p className="mb-2 text-xs font-medium uppercase tracking-wider text-zinc-500">Error</p>
          <p className="rounded border border-red-300 dark:border-red-900 bg-red-50 dark:bg-red-950/40 px-3 py-2 text-xs text-red-600 dark:text-red-400">{run.error_message}</p>
        </div>
      )}
    </div>
  )
}

export function RunsTable({ runs }: Props) {
  const [filters, setFilters]   = useState<RunFilters>({})
  const [page, setPage]         = useState(1)
  const [pageSize, setPageSize] = useState(20)
  const [viewing, setViewing]   = useState<AgentRun | undefined>(undefined)

  const filtered = useMemo(() => {
    const f = filterRuns(runs, filters)
    return sortRuns(f, 'started_at', 'desc')
  }, [runs, filters])

  const paginated = useMemo(
    () => filtered.slice((page - 1) * pageSize, page * pageSize),
    [filtered, page, pageSize]
  )

  function updateFilters(updater: (f: RunFilters) => RunFilters) {
    setFilters(updater)
    setPage(1)
  }

  const hasFilters = Object.values(filters).some(v => !!v)

  const inputCls = 'h-7 rounded border border-gray-300 bg-white px-2 text-xs text-zinc-700 focus:outline-none focus:ring-1 focus:ring-indigo-500 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200'

  return (
    <>
      <SlidePanel
        open={!!viewing}
        onClose={() => setViewing(undefined)}
        title={viewing ? `${viewing.run_type} · ${formatDate(viewing.started_at)}` : ''}
      >
        {viewing && <RunDetail run={viewing} />}
      </SlidePanel>

      {/* Filter toolbar */}
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <input
          type="date"
          value={filters.dateFrom ?? ''}
          onChange={e => updateFilters(f => ({ ...f, dateFrom: e.target.value }))}
          className={inputCls}
        />
        <span className="text-xs text-zinc-500">to</span>
        <input
          type="date"
          value={filters.dateTo ?? ''}
          onChange={e => updateFilters(f => ({ ...f, dateTo: e.target.value }))}
          className={inputCls}
        />

        <select
          value={filters.runType ?? ''}
          onChange={e => updateFilters(f => ({ ...f, runType: e.target.value }))}
          className={inputCls}
        >
          <option value="">All types</option>
          {RUN_TYPE_OPTIONS.map(v => <option key={v} value={v}>{v}</option>)}
        </select>

        <select
          value={filters.status ?? ''}
          onChange={e => updateFilters(f => ({ ...f, status: e.target.value }))}
          className={inputCls}
        >
          <option value="">All statuses</option>
          {STATUS_OPTIONS.map(v => <option key={v} value={v}>{v}</option>)}
        </select>

        {hasFilters && (
          <button
            onClick={() => { setFilters({}); setPage(1) }}
            className="h-7 rounded border border-gray-300 bg-white px-2 text-xs text-zinc-500 hover:text-zinc-900 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-400 dark:hover:text-zinc-100 transition-colors"
          >
            Clear
          </button>
        )}

        <span className="ml-auto text-xs text-zinc-500">{filtered.length} run{filtered.length !== 1 ? 's' : ''}</span>
      </div>

      {filtered.length === 0 ? (
        <EmptyState title={hasFilters ? 'No runs match these filters' : 'No agent runs yet'} />
      ) : (
        <>
          <div className="rounded-lg border border-gray-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/50 overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-gray-200 dark:border-zinc-800">
                  {['Started', 'Type', 'Model', 'Status', 'Duration', ''].map(label => (
                    <th key={label} className="px-4 py-2.5 text-left text-xs font-medium uppercase tracking-wider text-zinc-500 whitespace-nowrap">
                      {label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {paginated.map(run => (
                  <tr key={run.id} className="border-b border-gray-200/50 dark:border-zinc-800/50 last:border-0 hover:bg-gray-50 dark:hover:bg-zinc-800/30 transition-colors">
                    <td className="px-4 py-3 text-xs text-zinc-700 dark:text-zinc-300 whitespace-nowrap">{formatDate(run.started_at)}</td>
                    <td className="px-4 py-3 text-xs text-zinc-500 dark:text-zinc-400">{run.run_type}</td>
                    <td className="px-4 py-3 text-xs text-zinc-500 dark:text-zinc-400 font-mono">{run.model_name ?? '-'}</td>
                    <td className="px-4 py-3"><Badge value={run.status} /></td>
                    <td className="px-4 py-3 text-xs tabular-nums text-zinc-500 dark:text-zinc-400">{formatDuration(run.started_at, run.completed_at)}</td>
                    <td className="px-4 py-3">
                      <button
                        onClick={() => setViewing(run)}
                        className="rounded p-1.5 text-zinc-400 hover:bg-gray-100 hover:text-zinc-700 dark:text-zinc-500 dark:hover:bg-zinc-800 dark:hover:text-zinc-200 transition-colors"
                        aria-label="View details"
                      >
                        <Eye size={13} />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pagination
            total={filtered.length}
            page={page}
            pageSize={pageSize}
            onPage={setPage}
            onPageSize={setPageSize}
          />
        </>
      )}
    </>
  )
}
