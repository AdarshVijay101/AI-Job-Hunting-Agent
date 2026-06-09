'use client'

import { useState, useMemo, useEffect } from 'react'
import { useRouter, usePathname } from 'next/navigation'
import { ChevronUp, ChevronDown, ChevronsUpDown, Download } from 'lucide-react'
import { SlidePanel } from '@/components/ui/SlidePanel'
import { Badge } from '@/components/ui/Badge'
import { EmptyState } from '@/components/ui/EmptyState'
import { Pagination } from '@/components/ui/Pagination'
import { DateRangePicker } from '@/components/ui/DateRangePicker'
import {
  filterAllJobs, sortAllJobs,
  type AllJob, type AllJobFilters, type AllJobSortColumn, type AllJobSortDir,
} from '@/lib/utils/jobs'
import { formatScore, formatDate, formatDateIso } from '@/lib/utils/transforms'
import { exportToCsv } from '@/lib/utils/export'

function ScoreBar({ label, value }: { label: string; value: number | null }) {
  const v = value ?? 0
  return (
    <div>
      <div className="mb-1 flex justify-between text-xs">
        <span className="text-zinc-400">{label}</span>
        <span className="tabular-nums text-zinc-300">{formatScore(value)}</span>
      </div>
      <div className="h-1.5 rounded-full bg-zinc-800">
        <div className="h-1.5 rounded-full bg-indigo-500" style={{ width: `${v}%` }} />
      </div>
    </div>
  )
}

function StringList({ items, emptyText }: { items: string[] | null; emptyText: string }) {
  if (!items || items.length === 0) return <p className="text-xs text-zinc-500">{emptyText}</p>
  return (
    <ul className="space-y-1">
      {items.map((item, i) => (
        <li key={i} className="text-xs text-zinc-300">• {item}</li>
      ))}
    </ul>
  )
}

interface Props {
  jobs: AllJob[]
  sources: string[]
  initialFilters?: AllJobFilters
}

const COLUMNS: { key: AllJobSortColumn | null; label: string }[] = [
  { key: 'company_name',       label: 'Company' },
  { key: 'job_title',          label: 'Role' },
  { key: null,                 label: 'Location' },
  { key: 'source',             label: 'Source' },
  { key: 'prefilter_decision', label: 'Pre-filter' },
  { key: 'agent_status',       label: 'Agent' },
  { key: 'final_bucket',       label: 'Bucket' },
  { key: 'latest_ats_score',   label: 'Score' },
  { key: 'posted_at',         label: 'Posted' },
  { key: 'date_added',        label: 'Added' },
]

function SortIcon({ column, sortCol, sortDir }: { column: AllJobSortColumn | null; sortCol: AllJobSortColumn; sortDir: AllJobSortDir }) {
  if (!column) return null
  if (column !== sortCol) return <ChevronsUpDown size={12} className="text-zinc-600" />
  return sortDir === 'asc'
    ? <ChevronUp size={12} className="text-indigo-400" />
    : <ChevronDown size={12} className="text-indigo-400" />
}

const PREFILTER_OPTIONS    = ['pass', 'ambiguous', 'discard', 'not_run', 'error']
const AGENT_STATUS_OPTIONS = ['pending', 'in_progress', 'evaluated', 'skipped', 'not_ready', 'error']
const BUCKET_OPTIONS       = ['QUALIFIED', 'AMBIGUOUS', 'DISQUALIFIED']

function ReasonList({ label, items }: { label: string; items: { reason_code: string; reason_text: string }[] | null }) {
  if (!items || items.length === 0) return null
  return (
    <div>
      <p className="mb-1 text-xs font-medium uppercase tracking-wider text-zinc-500">{label}</p>
      <ul className="space-y-1">
        {items.map((r, i) => (
          <li key={i} className="text-xs text-zinc-300">
            <span className="font-mono text-zinc-500">{r.reason_code}</span>
            {r.reason_text && <span className="text-zinc-400"> — {r.reason_text}</span>}
          </li>
        ))}
      </ul>
    </div>
  )
}

function JobDetail({ job }: { job: AllJob }) {
  return (
    <div className="space-y-5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-xs text-zinc-500">{job.company_name}</p>
          <p className="text-sm font-medium text-zinc-100">{job.job_title}</p>
          <p className="mt-0.5 text-xs text-zinc-500">{job.location}</p>
        </div>
        {job.listing_link && (
          <a
            href={job.listing_link}
            target="_blank"
            rel="noopener noreferrer"
            className="flex-shrink-0 rounded bg-indigo-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-indigo-500 transition-colors"
          >
            Apply ↗
          </a>
        )}
      </div>

      <div className="flex flex-wrap gap-2">
        <Badge value={job.prefilter_decision} />
        <Badge value={job.agent_status} />
        {job.final_bucket && <Badge value={job.final_bucket} />}
      </div>

      <div className="grid grid-cols-2 gap-3 text-xs">
        <div>
          <p className="text-zinc-500">Source</p>
          <p className="text-zinc-200">{job.source}</p>
        </div>
        <div>
          <p className="text-zinc-500">Posted</p>
          <p className="text-zinc-200">{formatDate(job.posted_at)}</p>
        </div>
        <div>
          <p className="text-zinc-500">Added</p>
          <p className="text-zinc-200">{formatDate(job.date_added)}</p>
        </div>
        {job.latest_ats_score != null && (
          <div>
            <p className="text-zinc-500">ATS Score</p>
            <p className="text-2xl font-semibold tabular-nums text-zinc-100">{formatScore(job.latest_ats_score)}</p>
          </div>
        )}
      </div>

      {job.tech_stack_score != null && (
        <div>
          <p className="mb-3 text-xs font-medium uppercase tracking-wider text-zinc-500">Dimension Scores</p>
          <div className="space-y-2.5">
            <ScoreBar label="Tech Stack"  value={job.tech_stack_score} />
            <ScoreBar label="Seniority"   value={job.seniority_score} />
            <ScoreBar label="Domain"      value={job.domain_score} />
            <ScoreBar label="Clearance"   value={job.clearance_score} />
            <ScoreBar label="Overall Fit" value={job.overall_fit_score} />
          </div>
        </div>
      )}

      {job.reasoning_summary && (
        <div>
          <p className="mb-1 text-xs font-medium uppercase tracking-wider text-zinc-500">Reasoning</p>
          <p className="text-xs leading-relaxed text-zinc-300">{job.reasoning_summary}</p>
        </div>
      )}

      {job.top_strengths && job.top_strengths.length > 0 && (
        <div>
          <p className="mb-2 text-xs font-medium uppercase tracking-wider text-zinc-500">Top Strengths</p>
          <StringList items={job.top_strengths} emptyText="" />
        </div>
      )}

      {job.top_gaps && job.top_gaps.length > 0 && (
        <div>
          <p className="mb-2 text-xs font-medium uppercase tracking-wider text-zinc-500">Top Gaps</p>
          <StringList items={job.top_gaps} emptyText="" />
        </div>
      )}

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
        <div className="rounded border border-red-800 bg-red-950/50 px-3 py-2 text-xs text-red-400">
          Hard disqualifier detected
        </div>
      )}

      <ReasonList label="Pre-filter Reasons" items={job.prefilter_reasons} />
      <ReasonList label="Disqualifier Flags" items={job.disqualifier_flags} />

      {job.jd && (
        <div>
          <p className="mb-2 text-xs font-medium uppercase tracking-wider text-zinc-500">Job Description</p>
          <pre className="whitespace-pre-wrap text-xs leading-relaxed text-zinc-400">{job.jd}</pre>
        </div>
      )}
    </div>
  )
}

export function JobsTable({ jobs, sources, initialFilters = {} }: Props) {
  const router   = useRouter()
  const pathname = usePathname()
  const [filters, setFilters]   = useState<AllJobFilters>(initialFilters)
  const [page, setPage]         = useState(1)
  const [pageSize, setPageSize] = useState(20)
  const [selected, setSelected] = useState<AllJob | null>(null)
  const [sortCol, setSortCol]   = useState<AllJobSortColumn>('date_added')
  const [sortDir, setSortDir]   = useState<AllJobSortDir>('desc')

  const filtered = useMemo(() => {
    const f = filterAllJobs(jobs, filters)
    return sortAllJobs(f, sortCol, sortDir)
  }, [jobs, filters, sortCol, sortDir])

  const paginated = useMemo(
    () => filtered.slice((page - 1) * pageSize, page * pageSize),
    [filtered, page, pageSize]
  )

  useEffect(() => {
    const p = new URLSearchParams()
    if (filters.company)           p.set('company',      filters.company)
    if (filters.source)            p.set('source',       filters.source)
    if (filters.prefilterDecision) p.set('prefilter',    filters.prefilterDecision)
    if (filters.agentStatus)       p.set('agent',        filters.agentStatus)
    if (filters.finalBucket)       p.set('bucket',       filters.finalBucket)
    if (filters.postedFrom)        p.set('posted_from',  filters.postedFrom)
    if (filters.postedTo)          p.set('posted_to',    filters.postedTo)
    if (filters.addedFrom)         p.set('added_from',   filters.addedFrom)
    if (filters.addedTo)           p.set('added_to',     filters.addedTo)
    const qs = p.toString()
    router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false })
  }, [filters, pathname, router])

  function updateFilters(updater: (f: AllJobFilters) => AllJobFilters) {
    setFilters(updater)
    setPage(1)
  }

  function handleSort(col: AllJobSortColumn | null) {
    if (!col) return
    if (col === sortCol) setSortDir(d => d === 'asc' ? 'desc' : 'asc')
    else { setSortCol(col); setSortDir('desc') }
    setPage(1)
  }

  function handleExport() {
    exportToCsv(filtered, [
      { header: 'Company',    value: r => r.company_name ?? '' },
      { header: 'Role',       value: r => r.job_title ?? '' },
      { header: 'Location',   value: r => r.location ?? '' },
      { header: 'Source',     value: r => r.source },
      { header: 'Pre-filter', value: r => r.prefilter_decision },
      { header: 'Agent',      value: r => r.agent_status },
      { header: 'Bucket',     value: r => r.final_bucket ?? '' },
      { header: 'Score',      value: r => r.latest_ats_score != null ? r.latest_ats_score.toString() : '' },
      { header: 'Posted',     value: r => formatDateIso(r.posted_at) },
      { header: 'Date Added', value: r => formatDateIso(r.date_added) },
      { header: 'Link',       value: r => r.listing_link ?? '' },
    ], 'all-jobs.csv')
  }

  const hasFilters = Object.values(filters).some(v => !!v)

  return (
    <>
      {/* Filter toolbar */}
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <input
          type="text"
          placeholder="Company / Role…"
          value={filters.company ?? ''}
          onChange={e => updateFilters(f => ({ ...f, company: e.target.value }))}
          className="h-7 rounded border border-zinc-700 bg-zinc-800 px-2 text-xs text-zinc-200 placeholder-zinc-600 focus:outline-none focus:ring-1 focus:ring-indigo-500"
        />

        <select
          value={filters.source ?? ''}
          onChange={e => updateFilters(f => ({ ...f, source: e.target.value }))}
          className="h-7 rounded border border-zinc-700 bg-zinc-800 px-2 text-xs text-zinc-200 focus:outline-none focus:ring-1 focus:ring-indigo-500"
        >
          <option value="">All sources</option>
          {sources.map(s => <option key={s} value={s}>{s}</option>)}
        </select>

        <select
          value={filters.prefilterDecision ?? ''}
          onChange={e => updateFilters(f => ({ ...f, prefilterDecision: e.target.value }))}
          className="h-7 rounded border border-zinc-700 bg-zinc-800 px-2 text-xs text-zinc-200 focus:outline-none focus:ring-1 focus:ring-indigo-500"
        >
          <option value="">All pre-filter</option>
          {PREFILTER_OPTIONS.map(v => <option key={v} value={v}>{v}</option>)}
        </select>

        <select
          value={filters.agentStatus ?? ''}
          onChange={e => updateFilters(f => ({ ...f, agentStatus: e.target.value }))}
          className="h-7 rounded border border-zinc-700 bg-zinc-800 px-2 text-xs text-zinc-200 focus:outline-none focus:ring-1 focus:ring-indigo-500"
        >
          <option value="">All agent status</option>
          {AGENT_STATUS_OPTIONS.map(v => <option key={v} value={v}>{v}</option>)}
        </select>

        <select
          value={filters.finalBucket ?? ''}
          onChange={e => updateFilters(f => ({ ...f, finalBucket: e.target.value }))}
          className="h-7 rounded border border-zinc-700 bg-zinc-800 px-2 text-xs text-zinc-200 focus:outline-none focus:ring-1 focus:ring-indigo-500"
        >
          <option value="">All buckets</option>
          {BUCKET_OPTIONS.map(v => <option key={v} value={v}>{v}</option>)}
        </select>

        <DateRangePicker
          label="Posted"
          from={filters.postedFrom}
          to={filters.postedTo}
          onChange={(from, to) => updateFilters(f => ({ ...f, postedFrom: from, postedTo: to }))}
        />
        <DateRangePicker
          label="Added"
          from={filters.addedFrom}
          to={filters.addedTo}
          onChange={(from, to) => updateFilters(f => ({ ...f, addedFrom: from, addedTo: to }))}
        />

        {hasFilters && (
          <button
            onClick={() => { setFilters({}); setPage(1) }}
            className="h-7 rounded border border-zinc-700 bg-zinc-800 px-2 text-xs text-zinc-400 hover:text-zinc-100 transition-colors"
          >
            Clear
          </button>
        )}

        <div className="ml-auto flex items-center gap-2">
          <span className="text-xs text-zinc-500">{filtered.length} job{filtered.length !== 1 ? 's' : ''}</span>
          <button
            onClick={handleExport}
            disabled={filtered.length === 0}
            className="flex items-center gap-1 h-7 rounded border border-zinc-700 bg-zinc-800 px-2 text-xs text-zinc-400 hover:text-zinc-100 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
          >
            <Download size={11} /> Export
          </button>
        </div>
      </div>

      {/* Table */}
      {filtered.length === 0 ? (
        <EmptyState title={hasFilters ? 'No jobs match these filters' : 'No jobs in the pipeline yet'} />
      ) : (
        <>
          <div className="rounded-lg border border-zinc-800 bg-zinc-900/50 overflow-hidden">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-zinc-800">
                  {COLUMNS.map(col => (
                    <th
                      key={col.label}
                      onClick={() => handleSort(col.key)}
                      className={`px-4 py-2.5 text-left text-xs font-medium uppercase tracking-wider text-zinc-500 select-none ${col.key ? 'cursor-pointer hover:text-zinc-300' : ''}`}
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
                    key={job.id}
                    onClick={() => setSelected(job)}
                    className="cursor-pointer border-b border-zinc-800/50 last:border-0 hover:bg-zinc-800/30 transition-colors"
                  >
                    <td className="px-4 py-3 text-xs text-zinc-300">{job.company_name ?? '—'}</td>
                    <td className="px-4 py-3 text-xs font-medium max-w-[180px] truncate">
                      {job.listing_link ? (
                        <a
                          href={job.listing_link}
                          target="_blank"
                          rel="noopener noreferrer"
                          onClick={e => e.stopPropagation()}
                          className="text-indigo-400 hover:text-indigo-300 hover:underline transition-colors"
                        >
                          {job.job_title ?? '—'}
                        </a>
                      ) : (
                        <span className="text-zinc-100">{job.job_title ?? '—'}</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-xs text-zinc-400">{job.location ?? '—'}</td>
                    <td className="px-4 py-3 text-xs text-zinc-400">{job.source}</td>
                    <td className="px-4 py-3"><Badge value={job.prefilter_decision} /></td>
                    <td className="px-4 py-3"><Badge value={job.agent_status} /></td>
                    <td className="px-4 py-3">{job.final_bucket ? <Badge value={job.final_bucket} /> : <span className="text-xs text-zinc-600">—</span>}</td>
                    <td className="px-4 py-3 text-xs tabular-nums text-zinc-400">{formatScore(job.latest_ats_score)}</td>
                    <td className="px-4 py-3 text-xs text-zinc-400">{formatDate(job.posted_at)}</td>
                    <td className="px-4 py-3 text-xs text-zinc-400">{formatDate(job.date_added)}</td>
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
        onClose={() => setSelected(null)}
        title={selected ? `${selected.job_title ?? 'Job'} — ${selected.company_name ?? ''}` : ''}
      >
        {selected && <JobDetail job={selected} />}
      </SlidePanel>
    </>
  )
}
