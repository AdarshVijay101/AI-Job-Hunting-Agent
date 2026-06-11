'use client'

import { useState, useMemo, useEffect } from 'react'
import { useRouter, usePathname } from 'next/navigation'
import { ExternalLink, ChevronUp, ChevronDown, ChevronsUpDown, Download } from 'lucide-react'
import { SlidePanel } from '@/components/ui/SlidePanel'
import { Badge } from '@/components/ui/Badge'
import { EmptyState } from '@/components/ui/EmptyState'
import { Pagination } from '@/components/ui/Pagination'
import { DateRangePicker } from '@/components/ui/DateRangePicker'
import { ProofDrawer } from '@/components/proof/ProofDrawer'
import {
  filterApprovedJobs, sortApprovedJobs,
  type ApprovedJob, type ApprovedFilters, type SortColumn, type SortDir,
} from '@/lib/utils/approved'
import { formatScore, formatDate, formatDateIso } from '@/lib/utils/transforms'
import { exportToCsv } from '@/lib/utils/export'

interface Props {
  jobs: ApprovedJob[]
  sources: string[]
  initialFilters?: ApprovedFilters
}

function ScoreBar({ label, value }: { label: string; value: number | null }) {
  const v = value ?? 0
  return (
    <div>
      <div className="mb-1 flex justify-between text-xs">
        <span className="text-zinc-500 dark:text-zinc-400">{label}</span>
        <span className="tabular-nums text-zinc-700 dark:text-zinc-300">{formatScore(value)}</span>
      </div>
      <div className="h-1.5 rounded-full bg-gray-200 dark:bg-zinc-800">
        <div
          className="h-1.5 rounded-full bg-indigo-500"
          style={{ width: `${v}%` }}
        />
      </div>
    </div>
  )
}

function StringList({ items, emptyText }: { items: string[] | null; emptyText: string }) {
  if (!items || items.length === 0) return <p className="text-xs text-zinc-500">{emptyText}</p>
  return (
    <ul className="space-y-1">
      {items.map((item, i) => (
        <li key={i} className="text-xs text-zinc-600 dark:text-zinc-300">• {item}</li>
      ))}
    </ul>
  )
}

function JobDetail({ job }: { job: ApprovedJob }) {
  return (
    <div className="space-y-5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-xs text-zinc-500">{job.company_name}</p>
          <p className="text-sm font-medium text-zinc-900 dark:text-zinc-100">{job.job_title}</p>
          <p className="mt-0.5 text-xs text-zinc-500">{job.location}</p>
        </div>
        <div className="flex items-center gap-2">
          <Badge value={job.decision} />
          {job.listing_link && (
            <a
              href={job.listing_link}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center gap-1 rounded bg-indigo-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-indigo-500 transition-colors"
            >
              Apply <ExternalLink size={11} />
            </a>
          )}
        </div>
      </div>

      <div className="flex flex-wrap gap-x-6 gap-y-1 text-xs">
        {job.posted_at && (
          <div>
            <p className="text-zinc-500">Posted</p>
            <p className="text-zinc-700 dark:text-zinc-300">{formatDate(job.posted_at)}</p>
          </div>
        )}
        {job.evaluated_at && (
          <div>
            <p className="text-zinc-500">Evaluated</p>
            <p className="text-zinc-700 dark:text-zinc-300">{formatDate(job.evaluated_at)}</p>
          </div>
        )}
      </div>

      <div>
        <p className="mb-1 text-xs font-medium uppercase tracking-wider text-zinc-500">ATS Score</p>
        <p className="text-2xl font-semibold tabular-nums text-zinc-900 dark:text-zinc-100">{formatScore(job.ats_score)}</p>
      </div>

      <div>
        <p className="mb-3 text-xs font-medium uppercase tracking-wider text-zinc-500">Dimension Scores</p>
        <div className="space-y-2.5">
          <ScoreBar label="Tech Stack"   value={job.tech_stack_score} />
          <ScoreBar label="Seniority"    value={job.seniority_score} />
          <ScoreBar label="Domain"       value={job.domain_score} />
          <ScoreBar label="Clearance"    value={job.clearance_score} />
          <ScoreBar label="Overall Fit"  value={job.overall_fit_score} />
        </div>
      </div>

      {job.reasoning_summary && (
        <div>
          <p className="mb-1 text-xs font-medium uppercase tracking-wider text-zinc-500">Reasoning</p>
          <p className="text-xs leading-relaxed text-zinc-600 dark:text-zinc-300">{job.reasoning_summary}</p>
        </div>
      )}

      <div>
        <p className="mb-2 text-xs font-medium uppercase tracking-wider text-zinc-500">Top Strengths</p>
        <StringList items={job.top_strengths} emptyText="None recorded" />
      </div>

      <div>
        <p className="mb-2 text-xs font-medium uppercase tracking-wider text-zinc-500">Top Gaps</p>
        <StringList items={job.top_gaps} emptyText="None recorded" />
      </div>

      {job.missing_required_skills && job.missing_required_skills.length > 0 && (
        <div>
          <p className="mb-2 text-xs font-medium uppercase tracking-wider text-zinc-500">Missing Required Skills</p>
          <StringList items={job.missing_required_skills} emptyText="" />
        </div>
      )}

      {job.risk_flags && job.risk_flags.length > 0 && (
        <div>
          <p className="mb-2 text-xs font-medium uppercase tracking-wider text-zinc-500">Risk Flags</p>
          <StringList items={job.risk_flags} emptyText="" />
        </div>
      )}

      {job.hard_gate_found && (
        <div className="rounded border border-red-300 dark:border-red-800 bg-red-50 dark:bg-red-950/50 px-3 py-2 text-xs text-red-600 dark:text-red-400">
          Hard disqualifier detected
        </div>
      )}

      {job.jd && (
        <div>
          <p className="mb-2 text-xs font-medium uppercase tracking-wider text-zinc-500">Job Description</p>
          <pre className="whitespace-pre-wrap text-xs leading-relaxed text-zinc-500 dark:text-zinc-400">{job.jd}</pre>
        </div>
      )}
    </div>
  )
}

const COLUMNS: { key: SortColumn | null; label: string }[] = [
  { key: 'company_name', label: 'Company' },
  { key: 'job_title',    label: 'Role' },
  { key: null,           label: 'Location' },
  { key: null,           label: 'Source' },
  { key: 'ats_score',    label: 'Score' },
  { key: 'decision',     label: 'Decision' },
  { key: 'posted_at',    label: 'Posted' },
  { key: 'evaluated_at', label: 'Evaluated' },
]

function SortIcon({ column, sortCol, sortDir }: { column: SortColumn | null; sortCol: SortColumn; sortDir: SortDir }) {
  if (!column) return null
  if (column !== sortCol) return <ChevronsUpDown size={12} className="text-zinc-400 dark:text-zinc-600" />
  return sortDir === 'asc'
    ? <ChevronUp size={12} className="text-indigo-500 dark:text-indigo-400" />
    : <ChevronDown size={12} className="text-indigo-500 dark:text-indigo-400" />
}

export function ApprovedTable({ jobs, sources, initialFilters = {} }: Props) {
  const router   = useRouter()
  const pathname = usePathname()
  const [filters, setFilters]         = useState<ApprovedFilters>(initialFilters)
  const [page, setPage]               = useState(1)
  const [pageSize, setPageSize]       = useState(20)
  const [selected, setSelected]       = useState<ApprovedJob | null>(null)
  const [proofEvalId, setProofEvalId] = useState<string | null>(null)
  const [sortCol, setSortCol]         = useState<SortColumn>('ats_score')
  const [sortDir, setSortDir]         = useState<SortDir>('desc')

  const filtered = useMemo(() => {
    const f = filterApprovedJobs(jobs, filters)
    return sortApprovedJobs(f, sortCol, sortDir)
  }, [jobs, filters, sortCol, sortDir])

  const paginated = useMemo(
    () => filtered.slice((page - 1) * pageSize, page * pageSize),
    [filtered, page, pageSize]
  )

  useEffect(() => {
    const p = new URLSearchParams()
    if (filters.search)         p.set('search',       filters.search)
    if (filters.source)         p.set('source',       filters.source)
    if (filters.decision)       p.set('decision',     filters.decision)
    if (filters.evaluatedFrom)  p.set('eval_from',    filters.evaluatedFrom)
    if (filters.evaluatedTo)    p.set('eval_to',      filters.evaluatedTo)
    if (filters.postedFrom)     p.set('posted_from',  filters.postedFrom)
    if (filters.postedTo)       p.set('posted_to',    filters.postedTo)
    const qs = p.toString()
    router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false })
  }, [filters, pathname, router])

  function updateFilters(updater: (f: ApprovedFilters) => ApprovedFilters) {
    setFilters(updater)
    setPage(1)
  }

  function handleSort(col: SortColumn | null) {
    if (!col) return
    if (col === sortCol) setSortDir(d => d === 'asc' ? 'desc' : 'asc')
    else { setSortCol(col); setSortDir('desc') }
    setPage(1)
  }

  function handleExport() {
    exportToCsv(filtered, [
      { header: 'Company',   value: r => r.company_name ?? '' },
      { header: 'Role',      value: r => r.job_title ?? '' },
      { header: 'Location',  value: r => r.location ?? '' },
      { header: 'Source',    value: r => r.source },
      { header: 'Score',     value: r => r.ats_score.toString() },
      { header: 'Decision',  value: r => r.decision },
      { header: 'Posted',    value: r => formatDateIso(r.posted_at) },
      { header: 'Evaluated', value: r => formatDateIso(r.evaluated_at) },
      { header: 'Link',      value: r => r.listing_link ?? '' },
    ], 'approved-jobs.csv')
  }

  const hasFilters = !!(filters.search || filters.source || filters.decision || filters.evaluatedFrom || filters.evaluatedTo || filters.postedFrom || filters.postedTo)

  const inputCls = 'h-7 rounded border border-gray-300 bg-white px-2 text-xs text-zinc-700 placeholder-zinc-400 focus:outline-none focus:ring-1 focus:ring-indigo-500 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200 dark:placeholder-zinc-600'

  return (
    <>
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
          value={filters.source ?? ''}
          onChange={e => updateFilters(f => ({ ...f, source: e.target.value }))}
          className={inputCls}
        >
          <option value="">All sources</option>
          {sources.map(s => <option key={s} value={s}>{s}</option>)}
        </select>

        <select
          value={filters.decision ?? ''}
          onChange={e => updateFilters(f => ({ ...f, decision: e.target.value }))}
          className={inputCls}
        >
          <option value="">All decisions</option>
          <option value="QUALIFIED">Qualified</option>
          <option value="AMBIGUOUS">Ambiguous</option>
        </select>

        <DateRangePicker
          label="Evaluated"
          from={filters.evaluatedFrom}
          to={filters.evaluatedTo}
          onChange={(from, to) => updateFilters(f => ({ ...f, evaluatedFrom: from, evaluatedTo: to }))}
        />
        <DateRangePicker
          label="Posted"
          from={filters.postedFrom}
          to={filters.postedTo}
          onChange={(from, to) => updateFilters(f => ({ ...f, postedFrom: from, postedTo: to }))}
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
          <span className="text-xs text-zinc-500">{filtered.length} job{filtered.length !== 1 ? 's' : ''}</span>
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
        <EmptyState title={hasFilters ? 'No jobs match these filters' : 'No approved jobs yet'} />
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
                {paginated.map(job => (
                  <tr
                    key={job.job_id}
                    onClick={() => setSelected(job)}
                    className="cursor-pointer border-b border-gray-200/50 dark:border-zinc-800/50 last:border-0 hover:bg-gray-50 dark:hover:bg-zinc-800/30 transition-colors"
                  >
                    <td className="px-4 py-3 text-xs text-zinc-600 dark:text-zinc-300">{job.company_name ?? '—'}</td>
                    <td className="px-4 py-3 text-xs font-medium max-w-[200px] truncate">
                      {job.listing_link ? (
                        <a
                          href={job.listing_link}
                          target="_blank"
                          rel="noopener noreferrer"
                          onClick={e => e.stopPropagation()}
                          className="text-indigo-600 hover:text-indigo-500 hover:underline dark:text-indigo-400 dark:hover:text-indigo-300 transition-colors"
                        >
                          {job.job_title ?? '—'}
                        </a>
                      ) : (
                        <span className="text-zinc-900 dark:text-zinc-100">{job.job_title ?? '—'}</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-xs text-zinc-500 dark:text-zinc-400">{job.location ?? '—'}</td>
                    <td className="px-4 py-3 text-xs text-zinc-500 dark:text-zinc-400">{job.source}</td>
                    <td className="px-4 py-3 text-xs tabular-nums text-zinc-700 dark:text-zinc-200">{formatScore(job.ats_score)}</td>
                    <td className="px-4 py-3"><Badge value={job.decision} /></td>
                    <td className="px-4 py-3 text-xs text-zinc-500 dark:text-zinc-400">{formatDate(job.posted_at)}</td>
                    <td className="px-4 py-3 text-xs text-zinc-500 dark:text-zinc-400">{formatDate(job.evaluated_at)}</td>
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

      <SlidePanel
        open={!!selected}
        onClose={() => { setSelected(null); setProofEvalId(null) }}
        title={selected ? `${selected.job_title ?? 'Job'} — ${selected.company_name ?? ''}` : ''}
      >
        {selected && (
          <>
            <JobDetail job={selected} />
            {selected.evaluation_id && (
              <div className="mt-4 border-t border-gray-200 dark:border-zinc-800 pt-4">
                <button
                  onClick={() => setProofEvalId(id => id ? null : selected.evaluation_id)}
                  className="w-full rounded border border-gray-300 bg-white px-3 py-2 text-xs font-medium text-zinc-600 hover:bg-gray-50 hover:text-zinc-900 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-300 dark:hover:bg-zinc-700 dark:hover:text-zinc-100 transition-colors"
                >
                  {proofEvalId ? 'Hide Proof' : 'View Proof →'}
                </button>
              </div>
            )}
          </>
        )}
      </SlidePanel>

      <ProofDrawer
        evaluationId={proofEvalId}
        onClose={() => setProofEvalId(null)}
      />
    </>
  )
}
