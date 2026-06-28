'use client'

import { useState, useEffect, useCallback } from 'react'
import { Trash2, RefreshCw, AlertTriangle, Info } from 'lucide-react'

type Rule = 'pending' | 'disqualified' | 'skipped' | 'error' | 'terminal'

interface RuleConfig {
  rule: Rule
  label: string
  description: string
  defaultDays: number
}

const RULES: RuleConfig[] = [
  {
    rule: 'pending',
    label: 'Pending / Not Ready',
    description: 'Fetched but never evaluated (agent_status: pending or not_ready).',
    defaultDays: 7,
  },
  {
    rule: 'disqualified',
    label: 'Disqualified',
    description: 'Evaluated and scored below threshold or hard-gated by the ATS engine.',
    defaultDays: 14,
  },
  {
    rule: 'skipped',
    label: 'Skipped',
    description: 'Discarded by the pre-filter before any LLM evaluation.',
    defaultDays: 7,
  },
  {
    rule: 'error',
    label: 'Error',
    description: 'Failed during LLM evaluation (schema or API errors).',
    defaultDays: 3,
  },
  {
    rule: 'terminal',
    label: 'Terminal Applications',
    description: 'Rejected, withdrawn, or not-applied jobs older than the threshold.',
    defaultDays: 30,
  },
]

type Counts   = Record<Rule, number | null>
type DaysMap  = Record<Rule, number>
type Results  = Record<Rule, { deleted: number; at: string } | null>

const DEFAULT_DAYS: DaysMap  = { pending: 7, disqualified: 14, skipped: 7, error: 3, terminal: 30 }
const EMPTY_COUNTS: Counts   = { pending: null, disqualified: null, skipped: null, error: null, terminal: null }
const EMPTY_RESULTS: Results = { pending: null, disqualified: null, skipped: null, error: null, terminal: null }

function plural(n: number, word: string) {
  return `${n} ${word}${n !== 1 ? 's' : ''}`
}

export function CleanupPage() {
  const [days, setDays]         = useState<DaysMap>(DEFAULT_DAYS)
  const [counts, setCounts]     = useState<Counts>(EMPTY_COUNTS)
  const [loading, setLoading]   = useState(false)
  const [previewError, setPreviewError] = useState<string | null>(null)
  const [deleting, setDeleting] = useState<Rule | null>(null)
  const [confirm, setConfirm]   = useState<Rule | null>(null)
  const [results, setResults]   = useState<Results>(EMPTY_RESULTS)
  const [deleteError, setDeleteError] = useState<string | null>(null)

  const fetchPreview = useCallback(async (d: DaysMap) => {
    setLoading(true)
    setPreviewError(null)
    try {
      const params = new URLSearchParams({
        pending:      String(d.pending),
        disqualified: String(d.disqualified),
        skipped:      String(d.skipped),
        error:        String(d.error),
        terminal:     String(d.terminal),
      })
      const res  = await fetch(`/api/cleanup/preview?${params}`)
      const data = await res.json()
      if (!res.ok) throw new Error(data.error ?? 'Preview failed')
      setCounts(data)
    } catch (e) {
      setPreviewError(String(e))
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { fetchPreview(days) }, [])  // eslint-disable-line react-hooks/exhaustive-deps

  function handleDaysChange(rule: Rule, value: string) {
    const n = Math.max(1, Number(value) || 1)
    const next = { ...days, [rule]: n }
    setDays(next)
    setCounts(prev => ({ ...prev, [rule]: null }))
  }

  function handleDaysBlur(rule: Rule) {
    fetchPreview({ ...days })
  }

  async function handleDelete(rule: Rule) {
    setConfirm(null)
    setDeleting(rule)
    setDeleteError(null)
    try {
      const res  = await fetch('/api/cleanup', {
        method:  'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body:    JSON.stringify({ rule, days: days[rule] }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error ?? 'Deletion failed')
      setResults(prev => ({ ...prev, [rule]: { deleted: data.deleted, at: new Date().toLocaleTimeString('en-US', { timeZone: 'America/New_York' }) } }))
      // Refresh counts after deletion
      await fetchPreview({ ...days })
    } catch (e) {
      setDeleteError(String(e))
    } finally {
      setDeleting(null)
    }
  }

  return (
    <div className="max-w-3xl space-y-4">
      {/* Safety notice */}
      <div className="flex items-start gap-3 rounded-lg border border-amber-200 dark:border-amber-800/60 bg-amber-50 dark:bg-amber-950/30 px-4 py-3 text-xs text-amber-700 dark:text-amber-400">
        <AlertTriangle size={14} className="shrink-0 mt-0.5" />
        <p>
          <span className="font-medium">Qualified and Ambiguous jobs are never touched</span> unless you explicitly moved them to a terminal stage (rejected, withdrawn, not applied).{' '}
          All deletions are permanent.
        </p>
      </div>

      {previewError && (
        <p className="text-xs text-red-600 dark:text-red-400">{previewError}</p>
      )}
      {deleteError && (
        <p className="text-xs text-red-600 dark:text-red-400">{deleteError}</p>
      )}

      {/* Rule cards — 2 per row */}
      <div className="grid grid-cols-2 gap-4">
      {RULES.map(({ rule, label, description, defaultDays: _ }) => {
        const count  = counts[rule]
        const result = results[rule]
        const isDeleting = deleting === rule
        const isConfirming = confirm === rule

        return (
          <div
            key={rule}
            className="rounded-lg border border-gray-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/50 p-4 flex flex-col gap-3"
          >
            {/* Row 1: label + info icon */}
            <div className="flex items-center gap-1.5">
              <p className="text-sm font-medium text-zinc-900 dark:text-zinc-100">{label}</p>
              <div className="relative group shrink-0">
                <Info size={12} className="text-zinc-400 dark:text-zinc-600 cursor-default" />
                <div className="pointer-events-none absolute left-0 bottom-full mb-1.5 w-52 rounded bg-zinc-800 dark:bg-zinc-700 px-2.5 py-1.5 text-xs text-zinc-200 opacity-0 group-hover:opacity-100 transition-opacity z-10 shadow-lg">
                  {description}
                </div>
              </div>
            </div>

            {/* Row 2: interval + count + button */}
            <div className="flex items-center gap-2">
              {/* Days input */}
              <div className="flex items-center gap-1.5 text-xs text-zinc-500">
                <span>Older than</span>
                <input
                  type="number"
                  min={1}
                  value={days[rule]}
                  onChange={e => handleDaysChange(rule, e.target.value)}
                  onBlur={() => handleDaysBlur(rule)}
                  className="w-12 h-7 rounded border border-gray-300 dark:border-zinc-700 bg-white dark:bg-zinc-800 px-2 text-xs text-zinc-700 dark:text-zinc-200 text-center focus:outline-none focus:ring-1 focus:ring-indigo-500"
                />
                <span>days</span>
              </div>

              <div className="flex-1" />

              {/* Preview count */}
              <span className={`text-xs tabular-nums ${count === null ? 'text-zinc-400 dark:text-zinc-600' : count === 0 ? 'text-zinc-400 dark:text-zinc-500' : 'text-zinc-700 dark:text-zinc-300 font-medium'}`}>
                {loading || count === null ? '-' : plural(count, 'row')}
              </span>

              {/* Delete / Confirm buttons */}
              {!isConfirming ? (
                <button
                  onClick={() => { setConfirm(rule); setDeleteError(null) }}
                  disabled={isDeleting || count === 0 || count === null || loading}
                  className="flex items-center gap-1.5 h-7 rounded border border-red-200 dark:border-red-800/60 bg-white dark:bg-zinc-900 px-2.5 text-xs text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
                >
                  {isDeleting
                    ? <RefreshCw size={11} className="animate-spin" />
                    : <Trash2 size={11} />
                  }
                  {isDeleting ? 'Deleting…' : 'Delete'}
                </button>
              ) : (
                <div className="flex items-center gap-1.5">
                  <button
                    onClick={() => handleDelete(rule)}
                    className="h-7 rounded bg-red-600 px-2.5 text-xs font-medium text-white hover:bg-red-500 transition-colors"
                  >
                    Confirm
                  </button>
                  <button
                    onClick={() => setConfirm(null)}
                    className="h-7 rounded border border-gray-300 dark:border-zinc-700 bg-white dark:bg-zinc-800 px-2.5 text-xs text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 transition-colors"
                  >
                    Cancel
                  </button>
                </div>
              )}
            </div>

            {/* Success feedback */}
            {result && (
              <p className="text-xs text-green-600 dark:text-green-400">
                Deleted {plural(result.deleted, 'row')} at {result.at}.
              </p>
            )}
          </div>
        )
      })}
      </div>

      {/* Refresh preview button */}
      <div className="flex justify-end">
        <button
          onClick={() => fetchPreview(days)}
          disabled={loading}
          className="flex items-center gap-1.5 text-xs text-zinc-500 hover:text-zinc-700 dark:hover:text-zinc-300 disabled:opacity-40 transition-colors"
        >
          <RefreshCw size={11} className={loading ? 'animate-spin' : ''} />
          Refresh counts
        </button>
      </div>
    </div>
  )
}
