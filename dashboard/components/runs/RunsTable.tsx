'use client'

import { useState, useMemo } from 'react'
import { ChevronUp, ChevronDown, ChevronsUpDown, Download } from 'lucide-react'
import { Badge } from '@/components/ui/Badge'
import { EmptyState } from '@/components/ui/EmptyState'
import { Pagination } from '@/components/ui/Pagination'
import {
  filterRuns, sortRuns,
  type AgentRun, type RunFilters, type RunSortColumn, type RunSortDir,
} from '@/lib/utils/runs'
import { formatDate, formatDuration } from '@/lib/utils/transforms'
import { exportToCsv } from '@/lib/utils/export'

interface Props {
  runs: AgentRun[]
}

const COLUMNS: { key: RunSortColumn | null; label: string }[] = [
  { key: 'started_at',     label: 'Started' },
  { key: null,             label: 'Model' },
  { key: null,             label: 'Type' },
  { key: null,             label: 'Status' },
  { key: 'input_count',    label: 'Input' },
  { key: 'evaluated_count',label: 'Evaluated' },
  { key: 'qualified_count',label: 'Qualified' },
  { key: null,             label: 'Ambiguous' },
  { key: null,             label: 'Disqualified' },
  { key: 'error_count',    label: 'Errors' },
  { key: 'duration',       label: 'Duration' },
]

const STATUS_OPTIONS   = ['started', 'completed', 'failed']
const RUN_TYPE_OPTIONS = ['scheduled', 'manual', 'reprocess']

function SortIcon({ column, sortCol, sortDir }: { column: RunSortColumn | null; sortCol: RunSortColumn; sortDir: RunSortDir }) {
  if (!column) return null
  if (column !== sortCol) return <ChevronsUpDown size={12} className="text-zinc-600" />
  return sortDir === 'asc'
    ? <ChevronUp size={12} className="text-indigo-400" />
    : <ChevronDown size={12} className="text-indigo-400" />
}

function CountCell({ value, highlight }: { value: number; highlight?: boolean }) {
  return (
    <span className={`tabular-nums text-xs ${value > 0 && highlight ? 'text-red-400' : value > 0 ? 'text-zinc-200' : 'text-zinc-600'}`}>
      {value}
    </span>
  )
}

export function RunsTable({ runs }: Props) {
  const [filters, setFilters]   = useState<RunFilters>({})
  const [page, setPage]         = useState(1)
  const [pageSize, setPageSize] = useState(20)
  const [sortCol, setSortCol]   = useState<RunSortColumn>('started_at')
  const [sortDir, setSortDir]   = useState<RunSortDir>('desc')

  const filtered = useMemo(() => {
    const f = filterRuns(runs, filters)
    return sortRuns(f, sortCol, sortDir)
  }, [runs, filters, sortCol, sortDir])

  const paginated = useMemo(
    () => filtered.slice((page - 1) * pageSize, page * pageSize),
    [filtered, page, pageSize]
  )

  function updateFilters(updater: (f: RunFilters) => RunFilters) {
    setFilters(updater)
    setPage(1)
  }

  function handleSort(col: RunSortColumn | null) {
    if (!col) return
    if (col === sortCol) setSortDir(d => d === 'asc' ? 'desc' : 'asc')
    else { setSortCol(col); setSortDir('desc') }
    setPage(1)
  }

  function handleExport() {
    exportToCsv(filtered, [
      { header: 'Started',      value: r => formatDate(r.started_at) },
      { header: 'Model',        value: r => r.model_name ?? '' },
      { header: 'Type',         value: r => r.run_type },
      { header: 'Status',       value: r => r.status },
      { header: 'Input',        value: r => r.input_count.toString() },
      { header: 'Evaluated',    value: r => r.evaluated_count.toString() },
      { header: 'Qualified',    value: r => r.qualified_count.toString() },
      { header: 'Ambiguous',    value: r => r.ambiguous_count.toString() },
      { header: 'Disqualified', value: r => r.disqualified_count.toString() },
      { header: 'Errors',       value: r => r.error_count.toString() },
      { header: 'Duration',     value: r => formatDuration(r.started_at, r.completed_at) },
    ], 'run-history.csv')
  }

  const hasFilters = Object.values(filters).some(v => !!v)

  return (
    <>
      {/* Filter toolbar */}
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <input
          type="date"
          value={filters.dateFrom ?? ''}
          onChange={e => updateFilters(f => ({ ...f, dateFrom: e.target.value }))}
          className="h-7 rounded border border-zinc-700 bg-zinc-800 px-2 text-xs text-zinc-200 focus:outline-none focus:ring-1 focus:ring-indigo-500"
        />
        <span className="text-xs text-zinc-500">to</span>
        <input
          type="date"
          value={filters.dateTo ?? ''}
          onChange={e => updateFilters(f => ({ ...f, dateTo: e.target.value }))}
          className="h-7 rounded border border-zinc-700 bg-zinc-800 px-2 text-xs text-zinc-200 focus:outline-none focus:ring-1 focus:ring-indigo-500"
        />

        <select
          value={filters.runType ?? ''}
          onChange={e => updateFilters(f => ({ ...f, runType: e.target.value }))}
          className="h-7 rounded border border-zinc-700 bg-zinc-800 px-2 text-xs text-zinc-200 focus:outline-none focus:ring-1 focus:ring-indigo-500"
        >
          <option value="">All run types</option>
          {RUN_TYPE_OPTIONS.map(v => <option key={v} value={v}>{v}</option>)}
        </select>

        <select
          value={filters.status ?? ''}
          onChange={e => updateFilters(f => ({ ...f, status: e.target.value }))}
          className="h-7 rounded border border-zinc-700 bg-zinc-800 px-2 text-xs text-zinc-200 focus:outline-none focus:ring-1 focus:ring-indigo-500"
        >
          <option value="">All statuses</option>
          {STATUS_OPTIONS.map(v => <option key={v} value={v}>{v}</option>)}
        </select>

        {hasFilters && (
          <button
            onClick={() => { setFilters({}); setPage(1) }}
            className="h-7 rounded border border-zinc-700 bg-zinc-800 px-2 text-xs text-zinc-400 hover:text-zinc-100 transition-colors"
          >
            Clear
          </button>
        )}

        <div className="ml-auto flex items-center gap-2">
          <span className="text-xs text-zinc-500">{filtered.length} run{filtered.length !== 1 ? 's' : ''}</span>
          <button
            onClick={handleExport}
            disabled={filtered.length === 0}
            className="flex items-center gap-1 h-7 rounded border border-zinc-700 bg-zinc-800 px-2 text-xs text-zinc-400 hover:text-zinc-100 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
          >
            <Download size={11} /> Export
          </button>
        </div>
      </div>

      {filtered.length === 0 ? (
        <EmptyState title={hasFilters ? 'No runs match these filters' : 'No agent runs yet'} />
      ) : (
        <>
          <div className="rounded-lg border border-zinc-800 bg-zinc-900/50 overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-zinc-800">
                  {COLUMNS.map(col => (
                    <th
                      key={col.label}
                      onClick={() => handleSort(col.key)}
                      className={`px-4 py-2.5 text-left text-xs font-medium uppercase tracking-wider text-zinc-500 select-none whitespace-nowrap ${col.key ? 'cursor-pointer hover:text-zinc-300' : ''}`}
                    >
                      <span className="inline-flex items-center gap-1">
                        {col.label}
                        <SortIcon column={col.key} sortCol={sortCol} sortDir={sortDir} />
                      </span>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {paginated.map(run => (
                  <tr key={run.id} className="border-b border-zinc-800/50 last:border-0 hover:bg-zinc-800/30 transition-colors">
                    <td className="px-4 py-3 text-xs text-zinc-300 whitespace-nowrap">{formatDate(run.started_at)}</td>
                    <td className="px-4 py-3 text-xs text-zinc-400 font-mono">{run.model_name ?? '—'}</td>
                    <td className="px-4 py-3 text-xs text-zinc-400">{run.run_type}</td>
                    <td className="px-4 py-3"><Badge value={run.status} /></td>
                    <td className="px-4 py-3 text-center"><CountCell value={run.input_count} /></td>
                    <td className="px-4 py-3 text-center"><CountCell value={run.evaluated_count} /></td>
                    <td className="px-4 py-3 text-center"><CountCell value={run.qualified_count} /></td>
                    <td className="px-4 py-3 text-center"><CountCell value={run.ambiguous_count} /></td>
                    <td className="px-4 py-3 text-center"><CountCell value={run.disqualified_count} /></td>
                    <td className="px-4 py-3 text-center"><CountCell value={run.error_count} highlight /></td>
                    <td className="px-4 py-3 text-xs tabular-nums text-zinc-400">{formatDuration(run.started_at, run.completed_at)}</td>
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
