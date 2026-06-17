'use client'

import { useState, useEffect, useRef } from 'react'
import { useRouter, usePathname } from 'next/navigation'
import { ExternalLink, ChevronUp, ChevronDown, ChevronsUpDown, Download } from 'lucide-react'
import { SlidePanel } from '@/components/ui/SlidePanel'
import { Badge } from '@/components/ui/Badge'
import { EmptyState } from '@/components/ui/EmptyState'
import { Pagination } from '@/components/ui/Pagination'
import { DateRangePicker } from '@/components/ui/DateRangePicker'
import { ProofDrawer } from '@/components/proof/ProofDrawer'
import { getStageStyle, STAGE_OPTIONS } from '@/lib/ui/status-styles'
import { formatScore, formatDate } from '@/lib/utils/transforms'
import type { ApprovedJob, ApprovedFilters, SortColumn, SortDir } from '@/lib/utils/approved'

interface Props {
  jobs: ApprovedJob[]
  total: number
  sources: string[]
  initialFilters?: ApprovedFilters
  initialPage?: number
  initialPageSize?: number
  initialSort?: SortColumn
  initialDir?: SortDir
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
        <li key={i} className="text-xs text-zinc-600 dark:text-zinc-300">• {item}</li>
      ))}
    </ul>
  )
}

function JobDetail({
  job,
  notesValue,
  notesSaved,
  onNotesChange,
  onSaveNotes,
}: {
  job: ApprovedJob
  notesValue: string
  notesSaved: boolean
  onNotesChange: (v: string) => void
  onSaveNotes: () => void
}) {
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

      {/* Notes — editable */}
      <div>
        <div className="mb-1 flex items-center justify-between">
          <p className="text-xs font-medium uppercase tracking-wider text-zinc-500">Notes</p>
          <div className="flex items-center gap-2">
            {notesSaved && <span className="text-xs text-green-500 dark:text-green-400">Saved</span>}
            <button
              onClick={onSaveNotes}
              disabled={notesValue === (job.notes ?? '')}
              className="h-5 rounded bg-indigo-600 px-2 text-xs font-medium text-white hover:bg-indigo-500 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
            >
              Save
            </button>
          </div>
        </div>
        <textarea
          value={notesValue}
          onChange={e => onNotesChange(e.target.value)}
          rows={3}
          placeholder="Add your notes…"
          className="w-full rounded border border-gray-300 dark:border-zinc-700 bg-white dark:bg-zinc-800 px-2 py-1.5 text-xs text-zinc-700 dark:text-zinc-200 placeholder-zinc-400 dark:placeholder-zinc-600 resize-y focus:outline-none focus:ring-1 focus:ring-indigo-500"
        />
      </div>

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
  { key: null,           label: 'Stage' },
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

export function ApprovedTable({
  jobs,
  total,
  sources,
  initialFilters = {},
  initialPage = 1,
  initialPageSize = 25,
  initialSort = 'ats_score',
  initialDir = 'desc',
}: Props) {
  const router   = useRouter()
  const pathname = usePathname()

  const [filters, setFilters]         = useState<ApprovedFilters>(initialFilters)
  const [searchText, setSearchText]   = useState(initialFilters.search ?? '')
  const [page, setPage]               = useState(initialPage)
  const [pageSize, setPageSize]       = useState(initialPageSize)
  const [sortCol, setSortCol]         = useState<SortColumn>(initialSort)
  const [sortDir, setSortDir]         = useState<SortDir>(initialDir)
  const [selected, setSelected]       = useState<ApprovedJob | null>(null)
  const [proofEvalId, setProofEvalId] = useState<string | null>(null)
  const [stageMap, setStageMap]     = useState<Record<string, string>>({})
  const [notesValue, setNotesValue] = useState<string>('')
  const [notesSaved, setNotesSaved] = useState(false)
  const debounceRef   = useRef<ReturnType<typeof setTimeout> | null>(null)
  const savedTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => {
    if (selected) setNotesValue(selected.notes ?? '')
    setNotesSaved(false)
  }, [selected?.job_id])

  function pushUrl(f: ApprovedFilters, p: number, ps: number, sc: SortColumn, sd: SortDir) {
    const params = new URLSearchParams()
    if (f.search)         params.set('search',       f.search)
    if (f.source)         params.set('source',       f.source)
    if (f.decision)       params.set('decision',     f.decision)
    if (f.stage)          params.set('stage',        f.stage)
    if (f.evaluatedFrom)  params.set('eval_from',    f.evaluatedFrom)
    if (f.evaluatedTo)    params.set('eval_to',      f.evaluatedTo)
    if (f.postedFrom)     params.set('posted_from',  f.postedFrom)
    if (f.postedTo)       params.set('posted_to',    f.postedTo)
    if (p > 1)            params.set('page',         String(p))
    if (ps !== 25)        params.set('page_size',    String(ps))
    if (sc !== 'ats_score') params.set('sort',       sc)
    if (sd !== 'desc')    params.set('dir',          sd)
    const qs = params.toString()
    router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false })
  }

  function updateFilters(updater: (f: ApprovedFilters) => ApprovedFilters) {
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

  function handleSort(col: SortColumn | null) {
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
    if (filters.search)        params.set('search',      filters.search)
    if (filters.source)        params.set('source',      filters.source)
    if (filters.decision)      params.set('decision',    filters.decision)
    if (filters.stage)         params.set('stage',       filters.stage)
    if (filters.evaluatedFrom) params.set('eval_from',   filters.evaluatedFrom)
    if (filters.evaluatedTo)   params.set('eval_to',     filters.evaluatedTo)
    if (filters.postedFrom)    params.set('posted_from', filters.postedFrom)
    if (filters.postedTo)      params.set('posted_to',   filters.postedTo)
    params.set('sort', sortCol)
    params.set('dir', sortDir)
    window.location.href = `/api/approved/export?${params.toString()}`
  }

  async function handleStageChange(jobId: string, newStage: string) {
    const prev = stageMap[jobId] ?? jobs.find(j => j.job_id === jobId)?.application_stage ?? 'saved'
    setStageMap(m => ({ ...m, [jobId]: newStage }))
    const res = await fetch(`/api/jobs/${jobId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ application_stage: newStage }),
    })
    if (!res.ok) {
      setStageMap(m => ({ ...m, [jobId]: prev }))
    } else {
      setStageMap(m => { const n = { ...m }; delete n[jobId]; return n })
      router.refresh()
    }
  }

  async function handleSaveNotes() {
    if (!selected) return
    const res = await fetch(`/api/jobs/${selected.job_id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ notes: notesValue }),
    })
    if (res.ok) {
      setSelected(prev => prev ? { ...prev, notes: notesValue } : null)
      setNotesSaved(true)
      if (savedTimerRef.current) clearTimeout(savedTimerRef.current)
      savedTimerRef.current = setTimeout(() => setNotesSaved(false), 2000)
      router.refresh()
    }
  }

  useEffect(() => { setSearchText(filters.search ?? '') }, [filters.search])

  const hasFilters = !!(filters.search || filters.source || filters.decision || filters.stage || filters.evaluatedFrom || filters.evaluatedTo || filters.postedFrom || filters.postedTo)

  const inputCls = 'h-7 rounded border border-gray-300 bg-white px-2 text-xs text-zinc-700 placeholder-zinc-400 focus:outline-none focus:ring-1 focus:ring-indigo-500 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200 dark:placeholder-zinc-600'

  return (
    <>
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

        <select value={filters.decision ?? ''} onChange={e => updateFilters(f => ({ ...f, decision: e.target.value || undefined }))} className={inputCls}>
          <option value="">All decisions</option>
          <option value="QUALIFIED">Qualified</option>
          <option value="AMBIGUOUS">Ambiguous</option>
        </select>

        <select value={filters.stage ?? ''} onChange={e => updateFilters(f => ({ ...f, stage: e.target.value || undefined }))} className={inputCls}>
          <option value="">All stages</option>
          {STAGE_OPTIONS.map(s => (
            <option key={s} value={s}>{s.replace('_', ' ')}</option>
          ))}
        </select>

        <DateRangePicker
          label="Evaluated"
          from={filters.evaluatedFrom}
          to={filters.evaluatedTo}
          onChange={(from, to) => updateFilters(f => ({ ...f, evaluatedFrom: from || undefined, evaluatedTo: to || undefined }))}
        />
        <DateRangePicker
          label="Posted"
          from={filters.postedFrom}
          to={filters.postedTo}
          onChange={(from, to) => updateFilters(f => ({ ...f, postedFrom: from || undefined, postedTo: to || undefined }))}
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
          <span className="text-xs text-zinc-500">{total} job{total !== 1 ? 's' : ''}</span>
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
      {jobs.length === 0 ? (
        <EmptyState title={hasFilters ? 'No jobs match these filters' : 'No approved jobs yet'} />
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
                {jobs.map(job => (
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
                    <td className="px-4 py-3" onClick={e => e.stopPropagation()}>
                      <select
                        value={stageMap[job.job_id] ?? job.application_stage}
                        onChange={e => handleStageChange(job.job_id, e.target.value)}
                        className={`h-6 rounded border px-1.5 text-xs focus:outline-none focus:ring-1 focus:ring-indigo-500 ${getStageStyle(stageMap[job.job_id] ?? job.application_stage)}`}
                      >
                        {STAGE_OPTIONS.map(s => (
                          <option key={s} value={s}>{s.replace('_', ' ')}</option>
                        ))}
                      </select>
                    </td>
                    <td className="px-4 py-3 text-xs text-zinc-500 dark:text-zinc-400">{formatDate(job.posted_at)}</td>
                    <td className="px-4 py-3 text-xs text-zinc-500 dark:text-zinc-400">{formatDate(job.evaluated_at)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pagination total={total} page={page} pageSize={pageSize} onPage={handlePage} onPageSize={handlePageSize} />
        </>
      )}

      <SlidePanel
        open={!!selected}
        onClose={() => { setSelected(null); setProofEvalId(null) }}
        title={selected ? `${selected.job_title ?? 'Job'} — ${selected.company_name ?? ''}` : ''}
      >
        {selected && (
          <>
            <JobDetail
              job={selected}
              notesValue={notesValue}
              notesSaved={notesSaved}
              onNotesChange={setNotesValue}
              onSaveNotes={handleSaveNotes}
            />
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
