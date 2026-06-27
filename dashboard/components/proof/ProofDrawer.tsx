'use client'

import { useEffect, useState } from 'react'
import { X } from 'lucide-react'
import { Badge } from '@/components/ui/Badge'
import {
  filterProofRows, sortProofRows, getProofRowColor,
  type ProofRow, type ProofFilters,
} from '@/lib/utils/proof'
import { formatScore } from '@/lib/utils/transforms'

interface Props {
  evaluationId: string | null
  notes?: string | null
  onClose: () => void
}

const COLOR_CLASSES = {
  green:  { border: 'border-l-green-500',  chip: 'bg-green-100 text-green-700 dark:bg-green-950 dark:text-green-400' },
  yellow: { border: 'border-l-amber-500',  chip: 'bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-400' },
  red:    { border: 'border-l-red-500',    chip: 'bg-red-100 text-red-700 dark:bg-red-950 dark:text-red-400'    },
}

const IMPORTANCE_LABELS: Record<string, string> = {
  HARD_GATE:      'Hard Gate',
  REQUIRED:       'Required',
  RESPONSIBILITY: 'Responsibility',
  PREFERRED:      'Preferred',
}

function RequirementRow({ row }: { row: ProofRow }) {
  const [expanded, setExpanded] = useState(false)
  const color = getProofRowColor(row)
  const cls = COLOR_CLASSES[color]

  return (
    <div
      className={`border-l-2 ${cls.border} rounded-r bg-white dark:bg-zinc-900 border border-l-0 border-gray-200 dark:border-zinc-800 overflow-hidden`}
    >
      <button
        onClick={() => setExpanded(e => !e)}
        className="w-full px-4 py-3 text-left hover:bg-gray-50 dark:hover:bg-zinc-800/40 transition-colors"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5 min-w-0">
            <span className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-medium ${cls.chip}`}>
              {row.match_strength ?? 'NONE'}
            </span>
            <span className="rounded bg-gray-100 dark:bg-zinc-800 px-2 py-0.5 text-xs text-zinc-600 dark:text-zinc-400">
              {IMPORTANCE_LABELS[row.requirement_importance ?? ''] ?? row.requirement_importance}
            </span>
            <span className="rounded bg-gray-100 dark:bg-zinc-800 px-2 py-0.5 text-xs text-zinc-600 dark:text-zinc-400">
              {row.requirement_type}
            </span>
          </div>
          <span className="shrink-0 tabular-nums text-xs text-zinc-500 dark:text-zinc-400">
            {row.score_awarded ?? 0} / {row.max_score ?? 0}
          </span>
        </div>
        <p className="mt-1.5 text-xs font-medium text-zinc-800 dark:text-zinc-200 text-left">{row.requirement_text}</p>
      </button>

      {expanded && (
        <div className="px-4 pb-4 space-y-3 border-t border-gray-200 dark:border-zinc-800">
          {row.jd_evidence_quote && (
            <div className="pt-3">
              <p className="mb-1 text-xs font-medium uppercase tracking-wider text-zinc-500">JD Quote</p>
              <p className="text-xs italic leading-relaxed text-zinc-500 dark:text-zinc-400">&ldquo;{row.jd_evidence_quote}&rdquo;</p>
            </div>
          )}
          {row.resume_evidence_quote && (
            <div>
              <p className="mb-1 text-xs font-medium uppercase tracking-wider text-zinc-500">Resume Quote</p>
              <p className="text-xs italic leading-relaxed text-zinc-500 dark:text-zinc-400">&ldquo;{row.resume_evidence_quote}&rdquo;</p>
            </div>
          )}
          {row.explanation && (
            <div>
              <p className="mb-1 text-xs font-medium uppercase tracking-wider text-zinc-500">Explanation</p>
              <p className="text-xs leading-relaxed text-zinc-600 dark:text-zinc-300">{row.explanation}</p>
            </div>
          )}
          {row.uncertainty_reason && (
            <p className="text-xs text-zinc-500 italic">{row.uncertainty_reason}</p>
          )}
        </div>
      )}
    </div>
  )
}

export function ProofDrawer({ evaluationId, notes, onClose }: Props) {
  const [rows, setRows]       = useState<ProofRow[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError]     = useState<string | null>(null)
  const [filters, setFilters] = useState<ProofFilters>({})

  const open = !!evaluationId

  useEffect(() => {
    if (!evaluationId) { setRows([]); return }
    setLoading(true)
    setError(null)
    setFilters({})
    fetch(`/api/proof/${evaluationId}`)
      .then(r => r.json())
      .then(data => { setRows(data); setLoading(false) })
      .catch(e  => { setError(String(e)); setLoading(false) })
  }, [evaluationId])

  useEffect(() => {
    const handler = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    if (open) window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [open, onClose])

  const displayed = sortProofRows(filterProofRows(rows, filters))

  const meta = rows[0]
  const metLabel = (color: 'green' | 'yellow' | 'red') =>
    rows.filter(r => getProofRowColor(r) === color).length

  return (
    <>
      {open && (
        <div className="fixed inset-0 z-30 bg-black/40" onClick={onClose} aria-hidden="true" />
      )}

      <div
        className={`fixed inset-y-0 right-0 z-40 flex w-full max-w-xl flex-col border-l border-gray-200 dark:border-zinc-800 bg-gray-50 dark:bg-zinc-950 shadow-2xl transition-transform duration-300 ${
          open ? 'translate-x-0' : 'translate-x-full'
        }`}
      >
        {/* Header */}
        <div className="shrink-0 border-b border-gray-200 dark:border-zinc-800 px-5 py-4">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              {meta && (
                <>
                  <p className="text-xs text-zinc-500 mb-0.5">Resume: <span className="text-zinc-700 dark:text-zinc-300">{meta.resume_name}</span></p>
                  <p className="text-sm font-medium text-zinc-900 dark:text-zinc-100 truncate">{meta.job_title} · {meta.company_name}</p>
                  <div className="mt-1.5 flex items-center gap-2">
                    <span className="text-lg font-semibold tabular-nums text-zinc-900 dark:text-zinc-100">{formatScore(meta.ats_score)}</span>
                    <Badge value={meta.decision} />
                  </div>
                </>
              )}
              {!meta && !loading && <p className="text-sm text-zinc-500 dark:text-zinc-400">Requirement Proof</p>}
            </div>
            <button
              onClick={onClose}
              className="shrink-0 rounded p-1 text-zinc-500 hover:bg-gray-100 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100 transition-colors"
              aria-label="Close"
            >
              <X size={16} />
            </button>
          </div>

          {/* Notes (read-only) */}
          {notes && (
            <div className="mt-2">
              <p className="mb-0.5 text-xs font-medium uppercase tracking-wider text-zinc-500">Notes</p>
              <p className="text-xs leading-relaxed text-zinc-500 dark:text-zinc-400 whitespace-pre-wrap">{notes}</p>
            </div>
          )}

          {/* Stats row */}
          {rows.length > 0 && (
            <div className="mt-3 flex gap-3 text-xs">
              <span className="text-zinc-500">{rows.length} requirements</span>
              <span className="text-green-600 dark:text-green-400">{metLabel('green')} strong match</span>
              <span className="text-amber-600 dark:text-amber-400">{metLabel('yellow')} partial</span>
              <span className="text-red-600 dark:text-red-400">{metLabel('red')} gaps</span>
            </div>
          )}
        </div>

        {/* Filters */}
        <div className="shrink-0 flex flex-wrap items-center gap-2 border-b border-gray-200 dark:border-zinc-800 px-5 py-2.5">
          {(['all', 'matched', 'unmatched'] as const).map(v => (
            <button
              key={v}
              onClick={() => setFilters(f => ({ ...f, matched: v === 'all' ? undefined : v }))}
              className={`h-6 rounded px-2 text-xs transition-colors ${
                (filters.matched ?? 'all') === v
                  ? 'bg-indigo-600 text-white'
                  : 'bg-gray-100 text-zinc-600 hover:text-zinc-900 dark:bg-zinc-800 dark:text-zinc-400 dark:hover:text-zinc-100'
              }`}
            >
              {v === 'all' ? 'All' : v === 'matched' ? 'Met' : 'Gaps'}
            </button>
          ))}

          <select
            value={filters.importance ?? ''}
            onChange={e => setFilters(f => ({ ...f, importance: e.target.value || undefined }))}
            className="h-6 rounded border border-gray-300 dark:border-zinc-700 bg-white dark:bg-zinc-800 px-2 text-xs text-zinc-700 dark:text-zinc-200 focus:outline-none focus:ring-1 focus:ring-indigo-500"
          >
            <option value="">All importance</option>
            <option value="HARD_GATE">Hard Gate</option>
            <option value="REQUIRED">Required</option>
            <option value="RESPONSIBILITY">Responsibility</option>
            <option value="PREFERRED">Preferred</option>
          </select>

          <select
            value={filters.requirementType ?? ''}
            onChange={e => setFilters(f => ({ ...f, requirementType: e.target.value || undefined }))}
            className="h-6 rounded border border-gray-300 dark:border-zinc-700 bg-white dark:bg-zinc-800 px-2 text-xs text-zinc-700 dark:text-zinc-200 focus:outline-none focus:ring-1 focus:ring-indigo-500"
          >
            <option value="">All types</option>
            <option value="tech_stack">Tech Stack</option>
            <option value="seniority">Seniority</option>
            <option value="domain">Domain</option>
            <option value="clearance">Clearance</option>
          </select>

          <span className="ml-auto text-xs text-zinc-500">{displayed.length} shown</span>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-2">
          {loading && (
            <div className="flex items-center justify-center py-12 text-xs text-zinc-500">
              Loading proof rows…
            </div>
          )}
          {error && (
            <div className="rounded border border-red-300 dark:border-red-800 bg-red-50 dark:bg-red-950/50 px-3 py-2 text-xs text-red-600 dark:text-red-400">
              {error}
            </div>
          )}
          {!loading && !error && displayed.length === 0 && (
            <p className="py-12 text-center text-xs text-zinc-500">No requirements match these filters.</p>
          )}
          {!loading && !error && displayed.map(row => (
            <RequirementRow key={row.match_id} row={row} />
          ))}
        </div>
      </div>
    </>
  )
}
