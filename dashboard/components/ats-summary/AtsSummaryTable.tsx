'use client'

import { useState, useEffect, useRef } from 'react'
import { useRouter, usePathname } from 'next/navigation'
import { ChevronUp, ChevronDown, ChevronsUpDown, ExternalLink, Download } from 'lucide-react'
import { Badge } from '@/components/ui/Badge'
import { EmptyState } from '@/components/ui/EmptyState'
import { Pagination } from '@/components/ui/Pagination'
import { DateRangePicker } from '@/components/ui/DateRangePicker'
import { ProofDrawer } from '@/components/proof/ProofDrawer'
import { getStageStyle } from '@/lib/ui/status-styles'
import { formatScore, formatDate } from '@/lib/utils/transforms'
import type { AtsSummaryRow, AtsSummaryFilters, AtsSummarySortColumn, SortDir } from '@/lib/utils/ats-summary'

interface Props {
  rows: AtsSummaryRow[]
  total: number
  sources: string[]
  initialFilters?: AtsSummaryFilters
  initialPage?: number
  initialPageSize?: number
  initialSort?: AtsSummarySortColumn
  initialDir?: SortDir
}

const COLUMNS: { key: AtsSummarySortColumn | null; label: string }[] = [
  { key: 'company_name', label: 'Company'      },
  { key: 'job_title',    label: 'Role'         },
  { key: null,           label: 'Resume'       },
  { key: 'ats_score',    label: 'Score'        },
  { key: 'decision',     label: 'Decision'     },
  { key: null,           label: 'Stage'        },
  { key: 'proof_rows',   label: 'Requirements' },
  { key: 'matched_rows', label: 'Met'          },
  { key: 'missing_rows', label: 'Gaps'         },
  { key: null,           label: 'Hard Gate ✗'  },
  { key: null,           label: 'Model'        },
  { key: 'evaluated_at', label: 'Evaluated'    },
]

function SortIcon({ column, sortCol, sortDir }: { column: AtsSummarySortColumn | null; sortCol: AtsSummarySortColumn; sortDir: SortDir }) {
  if (!column) return null
  if (column !== sortCol) return <ChevronsUpDown size={12} className="text-zinc-400 dark:text-zinc-600" />
  return sortDir === 'asc'
    ? <ChevronUp size={12} className="text-indigo-500 dark:text-indigo-400" />
    : <ChevronDown size={12} className="text-indigo-500 dark:text-indigo-400" />
}

export function AtsSummaryTable({
  rows,
  total,
  sources,
  initialFilters = {},
  initialPage = 1,
  initialPageSize = 25,
  initialSort = 'evaluated_at',
  initialDir = 'desc',
}: Props) {
  const router   = useRouter()
  const pathname = usePathname()

  const [filters, setFilters]       = useState<AtsSummaryFilters>(initialFilters)
  const [searchText, setSearchText] = useState(initialFilters.search ?? '')
  const [page, setPage]             = useState(initialPage)
  const [pageSize, setPageSize]     = useState(initialPageSize)
  const [selectedId, setSelectedId]   = useState<string | null>(null)
  const [selectedNotes, setSelectedNotes] = useState<string | null>(null)
  const [sortCol, setSortCol]       = useState<AtsSummarySortColumn>(initialSort)
  const [sortDir, setSortDir]       = useState<SortDir>(initialDir)
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  function pushUrl(f: AtsSummaryFilters, p: number, ps: number, sc: AtsSummarySortColumn, sd: SortDir) {
    const params = new URLSearchParams()
    if (f.search)   params.set('search',    f.search)
    if (f.source)   params.set('source',    f.source)
    if (f.decision) params.set('decision',  f.decision)
    if (f.evalFrom) params.set('eval_from', f.evalFrom)
    if (f.evalTo)   params.set('eval_to',   f.evalTo)
    if (p > 1)      params.set('page',      String(p))
    if (ps !== 25)  params.set('page_size', String(ps))
    if (sc !== 'evaluated_at') params.set('sort', sc)
    if (sd !== 'desc')         params.set('dir',  sd)
    const qs = params.toString()
    router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false })
  }

  function updateFilters(updater: (f: AtsSummaryFilters) => AtsSummaryFilters) {
    const next = updater(filters)
    setFilters(next)
    pushUrl(next, 1, pageSize, sortCol, sortDir)
    setPage(1)
  }

  function handleSearchChange(value: string) {
    setSearchText(value)
    if (debounceRef.current) clearTimeout(debounceRef.current)
    debounceRef.current = setTimeout(() => {
      const next = { ...filters, search: value || undefined }
      setFilters(next)
      pushUrl(next, 1, pageSize, sortCol, sortDir)
      setPage(1)
    }, 300)
  }

  function handleSort(col: AtsSummarySortColumn | null) {
    if (!col) return
    const nextDir: SortDir = col === sortCol && sortDir === 'desc' ? 'asc' : 'desc'
    setSortCol(col)
    setSortDir(nextDir)
    pushUrl(filters, 1, pageSize, col, nextDir)
    setPage(1)
  }

  function handlePage(p: number) {
    setPage(p)
    pushUrl(filters, p, pageSize, sortCol, sortDir)
  }

  function handlePageSize(ps: number) {
    setPageSize(ps)
    pushUrl(filters, 1, ps, sortCol, sortDir)
    setPage(1)
  }

  function handleExport() {
    const params = new URLSearchParams()
    if (filters.search)   params.set('search',    filters.search)
    if (filters.source)   params.set('source',    filters.source)
    if (filters.decision) params.set('decision',  filters.decision)
    if (filters.evalFrom) params.set('eval_from', filters.evalFrom)
    if (filters.evalTo)   params.set('eval_to',   filters.evalTo)
    params.set('sort', sortCol)
    params.set('dir', sortDir)
    window.location.href = `/api/ats-summary/export?${params.toString()}`
  }

  useEffect(() => { setSearchText(filters.search ?? '') }, [filters.search])

  const hasFilters = Object.values(filters).some(v => !!v)

  const inputCls = 'h-7 rounded border border-gray-300 bg-white px-2 text-xs text-zinc-700 placeholder-zinc-400 focus:outline-none focus:ring-1 focus:ring-indigo-500 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200 dark:placeholder-zinc-600'

  return (
    <>
      <ProofDrawer evaluationId={selectedId} notes={selectedNotes} onClose={() => { setSelectedId(null); setSelectedNotes(null) }} />

      {/* Filter toolbar */}
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <input
          type="text"
          placeholder="Company / Role…"
          value={searchText}
          onChange={e => handleSearchChange(e.target.value)}
          className={inputCls}
        />

        <select value={filters.source ?? ''} onChange={e => updateFilters(f => ({ ...f, source: e.target.value || undefined }))} className={inputCls}>
          <option value="">All sources</option>
          {sources.map(s => <option key={s} value={s}>{s}</option>)}
        </select>

        <select
          value={filters.decision ?? ''}
          onChange={e => updateFilters(f => ({ ...f, decision: e.target.value || undefined }))}
          className={inputCls}
        >
          <option value="">All decisions</option>
          <option value="QUALIFIED">Qualified</option>
          <option value="AMBIGUOUS">Ambiguous</option>
          <option value="DISQUALIFIED">Disqualified</option>
        </select>

        <DateRangePicker
          label="Evaluated"
          from={filters.evalFrom}
          to={filters.evalTo}
          onChange={(from, to) => updateFilters(f => ({ ...f, evalFrom: from || undefined, evalTo: to || undefined }))}
        />

        {hasFilters && (
          <button
            onClick={() => {
              setFilters({})
              setSearchText('')
              setPage(1)
              pushUrl({}, 1, pageSize, sortCol, sortDir)
            }}
            className="h-7 rounded border border-gray-300 bg-white px-2 text-xs text-zinc-500 hover:text-zinc-900 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-400 dark:hover:text-zinc-100 transition-colors"
          >
            Clear
          </button>
        )}

        <div className="ml-auto flex items-center gap-2">
          <span className="text-xs text-zinc-500">{total} evaluation{total !== 1 ? 's' : ''}</span>
          <button
            onClick={handleExport}
            disabled={total === 0}
            className="flex items-center gap-1 h-7 rounded border border-gray-300 bg-white px-2 text-xs text-zinc-500 hover:text-zinc-900 disabled:opacity-40 disabled:cursor-not-allowed dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-400 dark:hover:text-zinc-100 transition-colors"
          >
            <Download size={11} /> Export
          </button>
        </div>
      </div>

      {/* Table */}
      {rows.length === 0 ? (
        <EmptyState title={hasFilters ? 'No evaluations match these filters' : 'No evaluations yet'} />
      ) : (
        <>
          <div className="rounded-lg border border-gray-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/50 overflow-x-auto">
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
                {rows.map(row => (
                  <tr
                    key={row.evaluation_id}
                    onClick={() => {
                      const next = selectedId === row.evaluation_id ? null : row.evaluation_id
                      setSelectedId(next)
                      setSelectedNotes(next ? (row.notes ?? null) : null)
                    }}
                    className={`cursor-pointer border-b border-gray-200/50 dark:border-zinc-800/50 last:border-0 transition-colors ${
                      selectedId === row.evaluation_id
                        ? 'bg-gray-100 dark:bg-zinc-800/60'
                        : 'hover:bg-gray-50 dark:hover:bg-zinc-800/30'
                    }`}
                  >
                    <td className="px-4 py-3 text-xs text-zinc-600 dark:text-zinc-300">{row.company_name ?? '-'}</td>
                    <td className="px-4 py-3 text-xs font-medium max-w-[180px] truncate">
                      {row.listing_link ? (
                        <a
                          href={row.listing_link}
                          target="_blank"
                          rel="noopener noreferrer"
                          onClick={e => e.stopPropagation()}
                          className="inline-flex items-center gap-1 text-indigo-600 hover:text-indigo-500 hover:underline dark:text-indigo-400 dark:hover:text-indigo-300 transition-colors"
                        >
                          {row.job_title ?? '-'} <ExternalLink size={10} />
                        </a>
                      ) : (
                        <span className="text-zinc-900 dark:text-zinc-100">{row.job_title ?? '-'}</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-xs text-zinc-500 dark:text-zinc-400">{row.resume_name ?? '-'}</td>
                    <td className="px-4 py-3 text-xs tabular-nums text-zinc-700 dark:text-zinc-200">{formatScore(row.ats_score)}</td>
                    <td className="px-4 py-3"><Badge value={row.decision ?? ''} /></td>
                    <td className="px-4 py-3">
                      <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ${getStageStyle(row.application_stage)}`}>
                        {row.application_stage.replaceAll('_', ' ')}
                      </span>
                    </td>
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
                    <td className="px-4 py-3 text-xs font-mono text-zinc-400 dark:text-zinc-500">{row.model_name ?? '-'}</td>
                    <td className="px-4 py-3 text-xs text-zinc-500 dark:text-zinc-400">{formatDate(row.evaluated_at)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pagination total={total} page={page} pageSize={pageSize} onPage={handlePage} onPageSize={handlePageSize} />
        </>
      )}
    </>
  )
}
