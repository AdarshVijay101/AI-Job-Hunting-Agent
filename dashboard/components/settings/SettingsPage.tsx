'use client'

import { useState, useRef } from 'react'
import { useRouter } from 'next/navigation'
import { Plus, X, ChevronDown, ChevronUp } from 'lucide-react'

// ─── Types ──────────────────────────────────────────────────────────────────

interface Props {
  apify:                  Record<string, unknown>
  apifyLastSaved:         string | null
  pipeline:               Record<string, unknown>
  pipelineLastSaved:      string | null
  profile:                Record<string, unknown>
  profileLastSaved:       string | null
  apifyMaxItemsCeiling?:       number
  maxEvaluationsCeiling?:      number
  maxConcurrentCeiling?:       number
}

// ─── Shared primitives ───────────────────────────────────────────────────────

const inputCls = 'h-8 w-full rounded border border-gray-300 bg-white px-2 text-xs text-zinc-700 focus:outline-none focus:ring-1 focus:ring-indigo-500 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200'
const labelCls = 'block mb-1 text-xs font-medium text-zinc-600 dark:text-zinc-400'

function SectionCard({ title, children, onSave, saving, saved, error, lastSaved, saveDisabled, defaultOpen = true }: {
  title: string
  children: React.ReactNode
  onSave: () => void
  saving: boolean
  saved: boolean
  error: string | null
  lastSaved: string | null
  saveDisabled?: boolean
  defaultOpen?: boolean
}) {
  const [open, setOpen] = useState(defaultOpen)
  const isNew = lastSaved === null

  return (
    <div className={`rounded-lg border bg-white dark:bg-zinc-900/50 ${isNew ? 'border-amber-300 dark:border-amber-700' : 'border-gray-200 dark:border-zinc-800'}`}>
      <div
        className="flex items-center justify-between px-5 py-4 cursor-pointer select-none"
        onClick={() => setOpen(o => !o)}
      >
        <div className="flex items-center gap-2">
          {open ? <ChevronUp size={14} className="text-zinc-400" /> : <ChevronDown size={14} className="text-zinc-400" />}
          <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">{title}</h2>
          {isNew
            ? <span className="rounded-full bg-amber-100 dark:bg-amber-900/40 px-2 py-0.5 text-xs text-amber-700 dark:text-amber-400">Not saved yet</span>
            : <span className="text-xs text-zinc-400 dark:text-zinc-600">Last saved {new Date(lastSaved).toLocaleDateString('en-US', { timeZone: 'America/New_York' })}</span>
          }
        </div>
        <div className="flex items-center gap-2" onClick={e => e.stopPropagation()}>
          {saved && <span className="text-xs text-green-500">Saved</span>}
          {error && <span className="text-xs text-red-500">{error}</span>}
          <button
            onClick={onSave}
            disabled={saving || saveDisabled}
            className="h-7 rounded bg-indigo-600 px-3 text-xs font-medium text-white hover:bg-indigo-500 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
          >
            {saving ? 'Saving…' : 'Save'}
          </button>
        </div>
      </div>
      {open && <div className="px-5 pb-5 space-y-4 border-t border-gray-100 dark:border-zinc-800 pt-4">{children}</div>}
    </div>
  )
}

function Toggle({ label, checked, onChange }: { label: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="flex items-center justify-between gap-4 cursor-pointer">
      <span className="text-xs text-zinc-600 dark:text-zinc-400">{label}</span>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        onClick={() => onChange(!checked)}
        className={`relative inline-flex h-5 w-9 shrink-0 rounded-full border-2 border-transparent transition-colors focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:ring-offset-1 ${
          checked ? 'bg-indigo-600' : 'bg-gray-300 dark:bg-zinc-600'
        }`}
      >
        <span className={`inline-block h-4 w-4 rounded-full bg-white shadow transform transition-transform ${checked ? 'translate-x-4' : 'translate-x-0'}`} />
      </button>
    </label>
  )
}

function TagListInput({ label, items, onChange }: { label: string; items: string[]; onChange: (v: string[]) => void }) {
  const [draft, setDraft] = useState('')
  const inputRef = useRef<HTMLInputElement>(null)

  function add() {
    const v = draft.trim()
    if (v && !items.includes(v)) onChange([...items, v])
    setDraft('')
    inputRef.current?.focus()
  }

  return (
    <div>
      <p className={labelCls}>{label}</p>
      <div className="flex flex-wrap gap-1.5 mb-2 min-h-[28px]">
        {items.map(item => (
          <span key={item} className="inline-flex items-center gap-1 rounded-full bg-indigo-100 dark:bg-indigo-950 px-2 py-0.5 text-xs text-indigo-700 dark:text-indigo-300">
            {item}
            <button onClick={() => onChange(items.filter(i => i !== item))} className="hover:text-indigo-900 dark:hover:text-indigo-100">
              <X size={10} />
            </button>
          </span>
        ))}
      </div>
      <div className="flex gap-1.5">
        <input
          ref={inputRef}
          value={draft}
          onChange={e => setDraft(e.target.value)}
          onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); add() } }}
          placeholder="Add item…"
          className={`${inputCls} flex-1`}
        />
        <button onClick={add} className="h-8 rounded border border-gray-300 dark:border-zinc-700 px-2 hover:bg-gray-50 dark:hover:bg-zinc-800 transition-colors">
          <Plus size={14} className="text-zinc-500" />
        </button>
      </div>
    </div>
  )
}

function JsonEditor({ label, value, onChange, error }: { label: string; value: string; onChange: (v: string) => void; error: string | null }) {
  return (
    <div>
      <p className={labelCls}>{label}</p>
      <textarea
        value={value}
        onChange={e => onChange(e.target.value)}
        rows={8}
        spellCheck={false}
        className={`w-full rounded border font-mono text-xs px-2 py-1.5 resize-y focus:outline-none focus:ring-1 focus:ring-indigo-500 ${
          error
            ? 'border-red-400 bg-red-50 dark:bg-red-950/20 text-red-700 dark:text-red-300'
            : 'border-gray-300 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-zinc-700 dark:text-zinc-200'
        }`}
      />
      {error && <p className="mt-1 text-xs text-red-500">{error}</p>}
    </div>
  )
}

// ─── Known boolean flags in apify base (everything else goes to extra JSON) ──

const KNOWN_LIST_FIELDS = ['titleSearch', 'titleExclusionSearch', 'locationSearch', 'organizationExclusionSearch', 'descriptionExclusionSearch'] as const
const KNOWN_BOOL_FIELDS  = ['includeAi', 'includeLinkedIn', 'removeAgency', 'aiHasSalary', 'aiVisaSponsorshipFilter', 'populateAiRemoteLocation', 'populateAiRemoteLocationDerived'] as const
const KNOWN_SCALAR_FIELDS = ['timeRange', 'limit', 'descriptionType'] as const
const ALL_KNOWN_BASE_FIELDS = new Set([...KNOWN_LIST_FIELDS, ...KNOWN_BOOL_FIELDS, ...KNOWN_SCALAR_FIELDS, 'remote only (legacy)'])

// ─── Section: Apify ───────────────────────────────────────────────────────────

function ApifySection({ initial, lastSaved, maxItemsCeiling }: { initial: Record<string, unknown>; lastSaved: string | null; maxItemsCeiling?: number }) {
  const router = useRouter()
  const base0 = (initial.base ?? {}) as Record<string, unknown>

  const [lists, setLists] = useState<Record<string, string[]>>(
    Object.fromEntries(KNOWN_LIST_FIELDS.map(f => [f, (base0[f] as string[] | undefined) ?? []]))
  )
  const [bools, setBools] = useState<Record<string, boolean>>(
    Object.fromEntries(KNOWN_BOOL_FIELDS.map(f => [f, !!(base0[f])]))
  )
  const [timeRange,       setTimeRange]       = useState(String(base0.timeRange       ?? ''))
  const [limit,           setLimit]           = useState(String(
    maxItemsCeiling != null
      ? Math.min(Number(base0.limit ?? 200), maxItemsCeiling)
      : Number(base0.limit ?? 200)
  ))
  const [descriptionType, setDescriptionType] = useState(String(base0.descriptionType ?? 'text'))

  // Extra fields = anything in base not in known set
  const extraInitial = Object.fromEntries(Object.entries(base0).filter(([k]) => !ALL_KNOWN_BASE_FIELDS.has(k)))
  const [extraJson, setExtraJson]   = useState(JSON.stringify(extraInitial, null, 2))
  const [extraError, setExtraError] = useState<string | null>(null)

  // datePostedAfter and timeRange are mutually exclusive in Apify — detect which is active
  function parsedExtra(): Record<string, unknown> {
    try { return JSON.parse(extraJson) } catch { return {} }
  }
  const datePostedAfterActive = !!(parsedExtra().datePostedAfter)

  const [runsJson, setRunsJson]   = useState(JSON.stringify(initial.runs ?? [], null, 2))
  const [runsError, setRunsError] = useState<string | null>(null)

  const [saving, setSaving] = useState(false)
  const [saved,  setSaved]  = useState(false)
  const [error,  setError]  = useState<string | null>(null)
  const savedTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  function validate(): Record<string, unknown> | null {
    let extra: Record<string, unknown> = {}
    let runs: unknown[] = []

    try { extra = JSON.parse(extraJson) } catch { setExtraError('Invalid JSON'); return null }
    if (typeof extra !== 'object' || Array.isArray(extra)) { setExtraError('Must be a JSON object'); return null }
    setExtraError(null)

    try { runs = JSON.parse(runsJson) } catch { setRunsError('Invalid JSON'); return null }
    if (!Array.isArray(runs)) { setRunsError('Must be a JSON array'); return null }
    setRunsError(null)

    const hasDatePostedAfter = !!(extra.datePostedAfter)
    const base: Record<string, unknown> = {
      // timeRange and datePostedAfter are mutually exclusive; omit timeRange when datePostedAfter is set
      ...(!hasDatePostedAfter && timeRange.trim() ? { timeRange: timeRange.trim() } : {}),
      limit: Number(limit),
      descriptionType: descriptionType.trim() || 'text',
      ...Object.fromEntries(KNOWN_BOOL_FIELDS.map(f => [f, bools[f]])),
      ...Object.fromEntries(KNOWN_LIST_FIELDS.map(f => [f, lists[f]])),
      ...extra,
    }

    return { base, runs }
  }

  async function handleSave() {
    const value = validate()
    if (!value) return
    setSaving(true); setError(null)
    const res = await fetch('/api/config/apify', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(value) })
    setSaving(false)
    if (!res.ok) { setError('Save failed'); return }
    setSaved(true)
    if (savedTimer.current) clearTimeout(savedTimer.current)
    savedTimer.current = setTimeout(() => setSaved(false), 2000)
    router.refresh()
  }

  const limitExceedsCeiling = maxItemsCeiling != null && Number(limit) > maxItemsCeiling

  return (
    <SectionCard title="Apify Search" onSave={handleSave} saving={saving} saved={saved} error={error} lastSaved={lastSaved} saveDisabled={limitExceedsCeiling}>
      <div className="grid grid-cols-3 gap-3">
        <div>
          <label className={labelCls}>
            Time Range
            {datePostedAfterActive && (
              <span className="ml-1.5 text-amber-500 font-normal normal-case">
                (ignored: datePostedAfter is set)
              </span>
            )}
          </label>
          <input
            value={timeRange}
            onChange={e => setTimeRange(e.target.value)}
            placeholder="e.g. 24h"
            disabled={datePostedAfterActive}
            className={`${inputCls} disabled:opacity-40 disabled:cursor-not-allowed`}
          />
        </div>
        <div>
          <label className={labelCls}>
            Limit (per label)
            {maxItemsCeiling != null && (
              <span className="ml-1.5 font-normal text-zinc-400 dark:text-zinc-500">
                (server ceiling: {maxItemsCeiling})
              </span>
            )}
          </label>
          <input
            type="number"
            value={limit}
            onChange={e => setLimit(e.target.value)}
            max={maxItemsCeiling}
            className={`${inputCls} ${limitExceedsCeiling ? 'border-amber-400 dark:border-amber-600' : ''}`}
          />
          {limitExceedsCeiling && (
            <p className="mt-1 text-xs text-amber-600 dark:text-amber-400">
              Exceeds server ceiling. Reduce to {maxItemsCeiling} or less to save.
            </p>
          )}
        </div>
        <div>
          <label className={labelCls}>Description Type</label>
          <input value={descriptionType} onChange={e => setDescriptionType(e.target.value)} placeholder="text" className={inputCls} />
        </div>
      </div>

      <div className="space-y-2">
        <p className={labelCls}>Flags</p>
        <div className="grid grid-cols-2 gap-2">
          {KNOWN_BOOL_FIELDS.map(f => (
            <Toggle key={f} label={f} checked={bools[f]} onChange={v => setBools(b => ({ ...b, [f]: v }))} />
          ))}
        </div>
      </div>

      {KNOWN_LIST_FIELDS.map(f => (
        <TagListInput key={f} label={f} items={lists[f]} onChange={v => setLists(l => ({ ...l, [f]: v }))} />
      ))}

      <JsonEditor label="Additional base fields (JSON object)" value={extraJson} onChange={v => { setExtraJson(v); setExtraError(null) }} error={extraError} />
      <JsonEditor label="Runs (JSON array)" value={runsJson} onChange={v => { setRunsJson(v); setRunsError(null) }} error={runsError} />
    </SectionCard>
  )
}

// ─── Section: Pipeline ────────────────────────────────────────────────────────

function PipelineSection({ initial, lastSaved, maxEvaluationsCeiling, maxConcurrentCeiling }: {
  initial: Record<string, unknown>
  lastSaved: string | null
  maxEvaluationsCeiling?: number
  maxConcurrentCeiling?: number
}) {
  const router = useRouter()
  const llm0     = (initial.llm     ?? {}) as Record<string, unknown>
  const exports0 = (initial.exports ?? {}) as Record<string, unknown>

  const [provider,         setProvider]         = useState(String(llm0.provider ?? ''))
  const [model,            setModel]            = useState(String(llm0.model ?? ''))
  const [maxJobs,          setMaxJobs]          = useState(String(
    maxEvaluationsCeiling != null
      ? Math.min(Number(llm0.max_jobs_per_run ?? 100), maxEvaluationsCeiling)
      : Number(llm0.max_jobs_per_run ?? 100)
  ))
  const [maxConcurrent,    setMaxConcurrent]    = useState(String(
    maxConcurrentCeiling != null
      ? Math.min(Number(llm0.max_concurrent_evaluations ?? 20), maxConcurrentCeiling)
      : Number(llm0.max_concurrent_evaluations ?? 20)
  ))
  const [stopOnQuota,      setStopOnQuota]      = useState(!!(llm0.stop_on_quota_error))
  const [exportsEnabled,   setExportsEnabled]   = useState(!!(exports0.enabled))
  const [outputDir,        setOutputDir]        = useState(String(exports0.output_dir ?? ''))

  const jobsExceedsCeiling       = maxEvaluationsCeiling != null && Number(maxJobs) > maxEvaluationsCeiling
  const concurrentExceedsCeiling = maxConcurrentCeiling  != null && Number(maxConcurrent) > maxConcurrentCeiling
  const saveDisabled = jobsExceedsCeiling || concurrentExceedsCeiling

  const [saving, setSaving] = useState(false)
  const [saved,  setSaved]  = useState(false)
  const [error,  setError]  = useState<string | null>(null)
  const savedTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  async function handleSave() {
    setSaving(true); setError(null)
    const value = {
      llm: { provider, model, max_jobs_per_run: Number(maxJobs), max_concurrent_evaluations: Number(maxConcurrent), stop_on_quota_error: stopOnQuota },
      exports: { enabled: exportsEnabled, output_dir: outputDir },
    }
    const res = await fetch('/api/config/pipeline', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(value) })
    setSaving(false)
    if (!res.ok) { setError('Save failed'); return }
    setSaved(true)
    if (savedTimer.current) clearTimeout(savedTimer.current)
    savedTimer.current = setTimeout(() => setSaved(false), 2000)
    router.refresh()
  }

  return (
    <SectionCard title="Pipeline Settings" onSave={handleSave} saving={saving} saved={saved} error={error} lastSaved={lastSaved} saveDisabled={saveDisabled}>
      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className={labelCls}>
            Max jobs per run
            {maxEvaluationsCeiling != null && (
              <span className="ml-1 font-normal text-zinc-400">(server ceiling: {maxEvaluationsCeiling})</span>
            )}
          </label>
          <input
            type="number"
            value={maxJobs}
            onChange={e => setMaxJobs(e.target.value)}
            className={`${inputCls} ${jobsExceedsCeiling ? 'border-amber-400 dark:border-amber-500' : ''}`}
          />
          {jobsExceedsCeiling && (
            <p className="mt-1 text-xs text-amber-600 dark:text-amber-400">
              Exceeds server ceiling. Reduce to {maxEvaluationsCeiling} or less to save.
            </p>
          )}
        </div>
        <div>
          <label className={labelCls}>
            Max concurrent evaluations
            {maxConcurrentCeiling != null && (
              <span className="ml-1 font-normal text-zinc-400">(server ceiling: {maxConcurrentCeiling})</span>
            )}
          </label>
          <input
            type="number"
            value={maxConcurrent}
            onChange={e => setMaxConcurrent(e.target.value)}
            className={`${inputCls} ${concurrentExceedsCeiling ? 'border-amber-400 dark:border-amber-500' : ''}`}
          />
          {concurrentExceedsCeiling && (
            <p className="mt-1 text-xs text-amber-600 dark:text-amber-400">
              Exceeds server ceiling. Reduce to {maxConcurrentCeiling} or less to save.
            </p>
          )}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className={labelCls}>LLM Provider</label>
          <input value={provider} onChange={e => setProvider(e.target.value)} className={inputCls} />
        </div>
        <div>
          <label className={labelCls}>LLM Model</label>
          <input value={model} onChange={e => setModel(e.target.value)} className={inputCls} />
        </div>
      </div>

      <div className="space-y-2">
        <Toggle label="Stop on quota error" checked={stopOnQuota}    onChange={setStopOnQuota} />
        <Toggle label="Enable CSV exports"  checked={exportsEnabled} onChange={setExportsEnabled} />
      </div>

      {exportsEnabled && (
        <div>
          <label className={labelCls}>Export output directory</label>
          <input value={outputDir} onChange={e => setOutputDir(e.target.value)} className={inputCls} />
        </div>
      )}
    </SectionCard>
  )
}

// ─── Section: Profile / Eligibility ──────────────────────────────────────────

const ELIGIBILITY_FLAGS: { key: string; label: string }[] = [
  { key: 'work_authorized',    label: 'Work authorized in the US' },
  { key: 'sponsorship_needed', label: 'Sponsorship needed (triggers FR-10)' },
  { key: 'itar_eligible',      label: 'ITAR eligible (triggers FR-11 if false)' },
  { key: 'clearance_current',  label: 'Active clearance (triggers FR-12 if false)' },
  { key: 'clearance_eligible', label: 'Clearance eligible (conditional phrases → ambiguous)' },
]

function ProfileSection({ initial, lastSaved }: { initial: Record<string, unknown>; lastSaved: string | null }) {
  const router = useRouter()
  const elig0  = (initial.eligibility ?? {}) as Record<string, boolean>
  const [flags, setFlags] = useState<Record<string, boolean>>(
    Object.fromEntries(ELIGIBILITY_FLAGS.map(f => [f.key, !!(elig0[f.key])]))
  )

  const [saving, setSaving] = useState(false)
  const [saved,  setSaved]  = useState(false)
  const [error,  setError]  = useState<string | null>(null)
  const savedTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  async function handleSave() {
    setSaving(true); setError(null)
    const res = await fetch('/api/config/profile', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ eligibility: flags }) })
    setSaving(false)
    if (!res.ok) { setError('Save failed'); return }
    setSaved(true)
    if (savedTimer.current) clearTimeout(savedTimer.current)
    savedTimer.current = setTimeout(() => setSaved(false), 2000)
    router.refresh()
  }

  return (
    <SectionCard title="Eligibility Flags" onSave={handleSave} saving={saving} saved={saved} error={error} lastSaved={lastSaved}>
      <div className="space-y-3">
        {ELIGIBILITY_FLAGS.map(f => (
          <Toggle key={f.key} label={f.label} checked={flags[f.key]} onChange={v => setFlags(fl => ({ ...fl, [f.key]: v }))} />
        ))}
      </div>
    </SectionCard>
  )
}

// ─── Root ─────────────────────────────────────────────────────────────────────

export function SettingsPage({ apify, apifyLastSaved, pipeline, pipelineLastSaved, profile, profileLastSaved, apifyMaxItemsCeiling, maxEvaluationsCeiling, maxConcurrentCeiling }: Props) {
  const noneConfigured = apifyLastSaved === null && pipelineLastSaved === null && profileLastSaved === null

  return (
    <div className="space-y-6">
      {noneConfigured && (
        <div className="rounded-lg border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/30 px-5 py-4">
          <p className="text-sm font-medium text-amber-800 dark:text-amber-300">Welcome! Your settings haven&apos;t been saved yet</p>
          <p className="mt-1 text-xs text-amber-700 dark:text-amber-400">
            The form shows suggested defaults, but nothing is stored for your account.
            Fill in each section below and hit <strong>Save</strong> before running the pipeline,
            otherwise runs will fail or use no configuration.
          </p>
        </div>
      )}
      <ApifySection    initial={apify}    lastSaved={apifyLastSaved} maxItemsCeiling={apifyMaxItemsCeiling} />
      <PipelineSection initial={pipeline} lastSaved={pipelineLastSaved} maxEvaluationsCeiling={maxEvaluationsCeiling} maxConcurrentCeiling={maxConcurrentCeiling} />
      <ProfileSection  initial={profile}  lastSaved={profileLastSaved} />
    </div>
  )
}
