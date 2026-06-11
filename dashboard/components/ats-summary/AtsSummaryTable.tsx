'use client'

import { useState, useMemo, useEffect } from 'react'
import { useRouter, usePathname } from 'next/navigation'
import { ChevronUp, ChevronDown, ChevronsUpDown, ExternalLink, Download } from 'lucide-react'
import { Badge } from '@/components/ui/Badge'
import { EmptyState } from '@/components/ui/EmptyState'
import { Pagination } from '@/components/ui/Pagination'
import { DateRangePicker } from '@/components/ui/DateRangePicker'
import { ProofDrawer } from '@/components/proof/ProofDrawer'
import {
  filterAtsSummaryRows,
  sortAtsSummaryRows,
  type AtsSummaryRow,
  type AtsSummaryFilters,
  type AtsSummarySortColumn,
  type SortDir,
} from '@/lib/utils/ats-summary'
import { formatScore, formatDate, formatDateIso } from '@/lib/utils/transforms'
import { exportToCsv } from '@/lib/utils/export'

interface Props {
  rows: AtsSummaryRow[]
  initialFilters?: AtsSummaryFilters
}

const COLUMNS: { key: AtsSummarySortColumn | null; label: string }[] = [
  { key: 'company_name', label: 'Company'      },
  { key: 'job_title',    label: 'Role'         },
  { key: null,           label: 'Resume'       },
  { key: 'ats_score',    label: 'Score'        },
  { key: 'decision',     label: 'Decision'     },
  { key: 'proof_rows',   label: 'Requirements' },
  { key: 'matched_rows', label: 'Met'          },
  { key: 'missing_rows', label: 'Gaps'         },
  { key: null,           label: 'Hard Gate ✗'  },
  { key: null,           label: 'Model'        },
  { key: 'evaluated_at', label: 'Evaluated'    },
]

function SortIcon({
  column, sortCol, sortDir,
}: {
  column: AtsSummarySortColumn | null
  sortCol: AtsSummarySortColumn
  sortDir: SortDir
}) {
  if (!column) return null
  if (column !== sortCol) return <ChevronsUpDown size={12} className="text-zinc-400 dark:text-zinc-600" />
  return sortDir === 'asc'
    ? <ChevronUp size={12} className="text-indigo-500 dark:text-indigo-400" />
    : <ChevronDown size={12} className="text-indigo-500 dark:text-indigo-400" />
}

export function AtsSummaryTable({ rows, initialFilters = {} }: Props) {
  const router   = useRouter()
  const pathname = usePathname()
  const [filters, setFilters]       = useState<AtsSummaryFilters>(initialFilters)
  const [page, setPage]             = useState(1)
  const [pageSize, setPageSize]     = useState(20)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [sortCol, setSortCol]       = useState<AtsSummarySortColumn>('evaluated_at')
  const [sortDir, setSortDir]       = useState<SortDir>('desc')

  const filtered = useMemo(() => {
    const f = filterAtsSummaryRows(rows, filters)
    return sortAtsSummaryRows(f, sortCol, sortDir)
  }, [rows, filters, sortCol, sortDir])

  const paginated = useMemo(
    () => filtered.slice((page - 1) * pageSize, page * pageSize),
    [filtered, page, pageSize]
  )

  useEffect(() => {
    const p = new URLSearchParams()
    if (filters.search)   p.set('search',   filters.search)
    if (filters.decision) p.set('decision', filters.decision)
    if (filters.dateFrom) p.set('from',     filters.dateFrom)
    if (filters.dateTo)   p.set('to',       filters.dateTo)
    const qs = p.toString()
    router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false })
  }, [filters, pathname, router])

  function updateFilters(updater: (f: AtsSummaryFilters) => AtsSummaryFilters) {
    setFilters(updater)
    setPage(1)
  }

  function handleSort(col: AtsSummarySortColumn | null) {
    if (!col) return
    if (col === sortCol) setSortDir(d => d === 'asc' ? 'desc' : 'asc')
    else { setSortCol(col); setSortDir('desc') }
    setPage(1)
  }

  function handleRowClick(row: AtsSummaryRow) {
    setSelectedId(prev => prev === row.evaluation_id ? null : row.evaluation_id)
  }

  function handleExport() {
    exportToCsv(filtered, [
      { header: 'Company',          value: r => r.company_name ?? '' },
      { header: 'Role',             value: r => r.job_title ?? '' },
      { header: 'Resume',           value: r => r.resume_name ?? '' },
      { header: 'Score',            value: r => r.ats_score != null ? r.ats_score.toString() : '' },
      { header: 'Decision',         value: r => r.decision ?? '' },
      { header: 'Requirements',     value: r => r.proof_rows.toString() },
      { header: 'Met',              value: r => r.matched_rows.toString() },
      { header: 'Gaps',             value: r => r.missing_rows.toString() },
      { header: 'Hard Gate Failed', value: r => r.hard_gate_failed_rows.toString() },
      { header: 'Model',            value: r => r.model_name ?? '' },
      { header: 'Evaluated',        value: r => formatDateIso(r.evaluated_at) },
      { header: 'Link',             value: r => r.listing_link ?? '' },
    ], 'ats-summary.csv')
  }

  const hasFilters = !!(filters.search || filters.decision || filters.dateFrom || filters.dateTo)

  const inputCls = 'h-7 rounded border border-gray-300 bg-white px-2 text-xs text-zinc-700 placeholder-zinc-400 focus:outline-none focus:ring-1 focus:ring-indigo-500 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200 dark:placeholder-zinc-600'

  return (
    <>
      <ProofDrawer
        evaluationId={selectedId}
        onClose={() => setSelectedId(null)}
      />

      {/* Filter toolbar */}
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <input
          type="text"
          placeholder="Company / Role…"
          value={filters.search ?? ''}
          onChange={e => updateFilters(f => ({ ...f, search: e.target.value }))}
          className={inputCls}
        />

        <select
          value={filters.decision ?? ''}
          onChange={e => updateFilters(f => ({ ...f, decision: e.target.value }))}
          className={inputCls}
        >
          <option value="">All decisions</option>
          <option value="QUALIFIED">Qualified</option>
          <option value="AMBIGUOUS">Ambiguous</option>
          <option value="DISQUALIFIED">Disqualified</option>
        </select>

        <DateRangePicker
          label="Evaluated"
          from={filters.dateFrom}
          to={filters.dateTo}
          onChange={(from, to) => updateFilters(f => ({ ...f, dateFrom: from, dateTo: to }))}
        />

        {hasFilters && (
          <button
            onClick={() => { setFilters({}); setPage(1) }}
            className="h-7 rounded border border-gray-300 bg-white px-2 text-xs text-zinc-500 hover:text-zinc-900 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-400 dark:hover:text-zinc-100 transition-colors"
          >
            Clear
          </button>
        )}

        <div className="ml-auto flex items-center gap-2">
          <span className="text-xs text-zinc-500">
            {filtered.length} evaluation{filtered.length !== 1 ? 's' : ''}
          </span>
          <button
            onClick={handleExport}
            disabled={filtered.length === 0}
            className="flex items-center gap-1 h-7 rounded border border-gray-300 bg-white px-2 text-xs text-zinc-500 hover:text-zinc-900 disabled:opacity-40 disabled:cursor-not-allowed dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-400 dark:hover:text-zinc-100 transition-colors"
          >
            <Download size={11} /> Export
          </button>
        </div>
      </div>

      {/* Table */}
      {filtered.length === 0 ? (
        <EmptyState title={hasFilters ? 'No evaluations match these filters' : 'No evaluations yet'} />
      ) : (
        <>
          <div className="rounded-lg border border-gray-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/50 overflow-hidden">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-gray-200 dark:border-zinc-800">
                  {COLUMNS.map(col => (
                    <th
                      key={col.label}
                      onClick={() => handleSort(col.key)}
                      className={`px-4 py-2.5 text-left text-xs font-medium uppercase tracking-wider text-zinc-500 select-none ${col.key ? 'cursor-pointer hover:text-zinc-700 dark:hover:text-zinc-300' : ''}`}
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
                {paginated.map(row => (
                  <tr
                    key={row.evaluation_id}
                    onClick={() => handleRowClick(row)}
                    className={`cursor-pointer border-b border-gray-200/50 dark:border-zinc-800/50 last:border-0 transition-colors ${
                      selectedId === row.evaluation_id
                        ? 'bg-gray-100 dark:bg-zinc-800/60'
                        : 'hover:bg-gray-50 dark:hover:bg-zinc-800/30'
                    }`}
                  >
                    <td className="px-4 py-3 text-xs text-zinc-600 dark:text-zinc-300">{row.company_name ?? '—'}</td>
                    <td className="px-4 py-3 text-xs font-medium max-w-[180px] truncate">
                      {row.listing_link ? (
                        <a
                          href={row.listing_link}
                          target="_blank"
                          rel="noopener noreferrer"
                          onClick={e => e.stopPropagation()}
                          className="inline-flex items-center gap-1 text-indigo-600 hover:text-indigo-500 hover:underline dark:text-indigo-400 dark:hover:text-indigo-300 transition-colors"
                        >
                          {row.job_title ?? '—'} <ExternalLink size={10} />
                        </a>
                      ) : (
                        <span className="text-zinc-900 dark:text-zinc-100">{row.job_title ?? '—'}</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-xs text-zinc-500 dark:text-zinc-400">{row.resume_name ?? '—'}</td>
                    <td className="px-4 py-3 text-xs tabular-nums text-zinc-700 dark:text-zinc-200">{formatScore(row.ats_score)}</td>
                    <td className="px-4 py-3"><Badge value={row.decision ?? ''} /></td>
                    <td className="px-4 py-3 text-xs tabular-nums text-zinc-500 dark:text-zinc-400">{row.proof_rows}</td>
                    <td className="px-4 py-3 text-xs tabular-nums text-green-600 dark:text-green-400">{row.matched_rows}</td>
                    <td className="px-4 py-3 text-xs tabular-nums text-amber-600 dark:text-amber-400">{row.missing_rows}</td>
                    <td className="px-4 py-3 text-xs tabular-nums">
                      {row.hard_gate_failed_rows > 0 ? (
                        <span className="text-red-600 dark:text-red-400">{row.hard_gate_failed_rows}</span>
                      ) : (
                        <span className="text-zinc-400 dark:text-zinc-600">0</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-xs font-mono text-zinc-400 dark:text-zinc-500">{row.model_name ?? '—'}</td>
                    <td className="px-4 py-3 text-xs text-zinc-500 dark:text-zinc-400">{formatDate(row.evaluated_at)}</td>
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
