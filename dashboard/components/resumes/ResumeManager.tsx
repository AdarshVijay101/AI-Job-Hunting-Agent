'use client'

import { useState, useEffect } from 'react'
import { useRouter } from 'next/navigation'
import { Plus, CheckCircle, Circle, Eye, Pencil, Trash2, ShieldOff } from 'lucide-react'
import { SlidePanel } from '@/components/ui/SlidePanel'
import { ConfirmModal } from '@/components/ui/ConfirmModal'
import { EmptyState } from '@/components/ui/EmptyState'
import { ResumeForm } from '@/components/resumes/ResumeForm'
import { formatDate } from '@/lib/utils/transforms'
import { AUTH_STATUS_OPTIONS, RELOCATION_OPTIONS } from '@/lib/utils/resume'
import type { ResumeVersion } from '@/lib/utils/resume'

interface Props {
  initialResumes: ResumeVersion[]
}

function ResumeDetail({ r }: { r: ResumeVersion }) {
  const fields: { label: string; value: string | null }[] = [
    { label: 'Label',       value: r.resume_name },
    { label: 'Target Role',  value: r.target_role },
    { label: 'Location',     value: r.current_location },
    { label: 'Relocation',   value: r.relocation_preference ? (RELOCATION_OPTIONS.find(o => o.value === r.relocation_preference)?.label ?? r.relocation_preference) : null },
    { label: 'Rel. Locations', value: r.relocation_preference === 'LIMITED' ? (r.relocation_notes ?? null) : null },
    { label: 'Work Auth',    value: r.work_authorization ? (AUTH_STATUS_OPTIONS.find(o => o.value === r.work_authorization!.status)?.label ?? r.work_authorization.status) : null },
    { label: 'H-1B Needed',  value: r.work_authorization ? (r.work_authorization.needs_sponsorship ? 'Yes' : 'No') : null },
    { label: 'Auth Notes',   value: r.work_authorization?.notes ?? null },
    { label: 'Created',      value: formatDate(r.created_at) },
  ]

  return (
    <div className="space-y-5">
      <div className="space-y-2">
        {fields.map(({ label, value }) =>
          value ? (
            <div key={label} className="flex gap-3">
              <span className="w-28 shrink-0 text-xs text-zinc-500">{label}</span>
              <span className="text-xs text-zinc-700 dark:text-zinc-200 break-all">{value}</span>
            </div>
          ) : null
        )}
      </div>

      {r.experience && (
        <div>
          <p className="mb-2 text-xs font-medium uppercase tracking-wider text-zinc-500">Experience</p>
          <pre className="whitespace-pre-wrap text-xs leading-relaxed text-zinc-600 dark:text-zinc-300">{r.experience}</pre>
        </div>
      )}

      <details className="rounded border border-gray-200 dark:border-zinc-800">
        <summary className="cursor-pointer px-3 py-2 text-xs text-zinc-500 hover:text-zinc-700 dark:hover:text-zinc-300 select-none">
          Preview (what the AI sees)
        </summary>
        <pre className="px-3 pb-3 pt-1 text-xs leading-relaxed text-zinc-500 dark:text-zinc-400 whitespace-pre-wrap">{r.resume_text}</pre>
      </details>
    </div>
  )
}

export function ResumeManager({ initialResumes }: Props) {
  const router = useRouter()
  const [resumes, setResumes]         = useState(initialResumes)
  const [formOpen, setFormOpen]       = useState(false)
  const [viewOpen, setViewOpen]       = useState(false)
  const [editing, setEditing]         = useState<ResumeVersion | undefined>(undefined)
  const [viewing, setViewing]         = useState<ResumeVersion | undefined>(undefined)
  const [deleteError, setDeleteError]         = useState<string | null>(null)
  const [activating, setActivating]           = useState<string | null>(null)
  const [deleting, setDeleting]               = useState<string | null>(null)
  const [consentTarget, setConsentTarget]     = useState<ResumeVersion | null>(null)
  const [withdrawTarget, setWithdrawTarget]   = useState<ResumeVersion | null>(null)
  const [withdrawing, setWithdrawing]         = useState<string | null>(null)

  useEffect(() => { setResumes(initialResumes) }, [initialResumes])

  function openCreate() {
    setEditing(undefined)
    setFormOpen(true)
    setDeleteError(null)
  }

  function openEdit(r: ResumeVersion) {
    setEditing(r)
    setFormOpen(true)
    setDeleteError(null)
  }

  function openView(r: ResumeVersion) {
    setViewing(r)
    setViewOpen(true)
  }

  function handleSuccess() {
    setFormOpen(false)
    setEditing(undefined)
    router.refresh()
  }

  async function handleConsentConfirm() {
    if (!consentTarget) return
    const id = consentTarget.id
    setActivating(id)
    setConsentTarget(null)
    await fetch(`/api/resumes/${id}/activate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ consent: true }),
    })
    setActivating(null)
    router.refresh()
  }

  async function handleWithdrawConfirm() {
    if (!withdrawTarget) return
    const id = withdrawTarget.id
    setWithdrawing(id)
    setWithdrawTarget(null)
    await fetch(`/api/resumes/${id}/withdraw-consent`, { method: 'POST' })
    setWithdrawing(null)
    router.refresh()
  }

  async function handleDelete(r: ResumeVersion) {
    setDeleting(r.id)
    setDeleteError(null)
    const res = await fetch(`/api/resumes/${r.id}`, { method: 'DELETE' })
    setDeleting(null)
    if (!res.ok) {
      const body = await res.json().catch(() => ({}))
      setDeleteError(body.error ?? 'Could not delete resume.')
      return
    }
    router.refresh()
  }

  return (
    <>
      {/* PII consent modal */}
      <ConfirmModal
        open={consentTarget !== null}
        title="Confirm AI Evaluation Consent"
        confirmLabel="I Consent — Activate Profile"
        onConfirm={handleConsentConfirm}
        onCancel={() => setConsentTarget(null)}
        loading={activating !== null}
      >
        <p>
          Activating <strong className="text-zinc-900 dark:text-zinc-100">{consentTarget?.resume_name ?? 'this profile'}</strong> means
          your resume text will be sent to a third-party AI provider on each evaluation run.
        </p>
        <p className="text-xs text-zinc-500 dark:text-zinc-400">
          This includes all experience, skills, work authorization, and location data you have entered.
          You can deactivate this profile at any time by activating a different one.
        </p>
      </ConfirmModal>

      {/* Consent withdrawal modal */}
      <ConfirmModal
        open={withdrawTarget !== null}
        title="Withdraw AI Evaluation Consent"
        confirmLabel="Withdraw Consent"
        onConfirm={handleWithdrawConfirm}
        onCancel={() => setWithdrawTarget(null)}
        loading={withdrawing !== null}
      >
        <p>
          This will deactivate <strong className="text-zinc-900 dark:text-zinc-100">{withdrawTarget?.resume_name ?? 'this profile'}</strong> and
          stop it from being sent to any AI provider.
        </p>
        <p className="text-xs text-zinc-500 dark:text-zinc-400">
          Your profile data is not deleted. You can re-activate it at any time by consenting again.
        </p>
      </ConfirmModal>

      {/* View panel */}
      <SlidePanel
        open={viewOpen}
        onClose={() => setViewOpen(false)}
        title={viewing ? (viewing.resume_name ?? 'Resume') : ''}
      >
        {viewing && <ResumeDetail r={viewing} />}
      </SlidePanel>

      {/* Edit / Create panel */}
      <SlidePanel
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editing ? `Edit — ${editing.resume_name ?? 'Profile'}` : 'New Profile'}
      >
        <ResumeForm
          key={editing?.id ?? 'new'}
          resume={editing}
          onSuccess={handleSuccess}
          onCancel={() => setFormOpen(false)}
        />
      </SlidePanel>

      {/* Toolbar */}
      <div className="mb-6 flex items-center justify-between">
        <p className="text-xs text-zinc-500">
          {resumes.length} profile{resumes.length !== 1 ? 's' : ''}
          {resumes.some(r => r.is_active) ? '' : ' — no active profile'}
        </p>
        <button
          onClick={openCreate}
          className="flex items-center gap-1.5 h-8 rounded bg-indigo-600 px-3 text-xs font-medium text-white hover:bg-indigo-500 transition-colors"
        >
          <Plus size={13} /> New Profile
        </button>
      </div>

      {deleteError && (
        <div className="mb-4 flex items-start justify-between gap-3 rounded border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/50 px-4 py-3">
          <p className="text-xs text-amber-700 dark:text-amber-400">{deleteError}</p>
          <button
            onClick={() => setDeleteError(null)}
            className="shrink-0 text-xs text-amber-600 hover:text-amber-800 dark:hover:text-amber-300"
          >
            Dismiss
          </button>
        </div>
      )}

      {resumes.length === 0 ? (
        <EmptyState title="No profiles yet — create one to get started" />
      ) : (
        <div className="space-y-3">
          {resumes.map(r => (
            <div
              key={r.id}
              className={`rounded-lg border p-4 transition-colors ${
                r.is_active
                  ? 'border-indigo-300 bg-indigo-50/50 dark:border-indigo-700 dark:bg-indigo-950/30'
                  : 'border-gray-200 bg-white dark:border-zinc-800 dark:bg-zinc-900/50'
              }`}
            >
              <div className="flex items-start justify-between gap-4">
                {/* Left: info */}
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    {r.is_active
                      ? <CheckCircle size={14} className="shrink-0 text-indigo-500 dark:text-indigo-400" />
                      : <Circle      size={14} className="shrink-0 text-zinc-400 dark:text-zinc-600" />
                    }
                    <p className="text-sm font-medium text-zinc-900 dark:text-zinc-100 truncate">
                      {r.resume_name ?? 'Untitled'}
                    </p>
                    {r.is_active && (
                      <span className="shrink-0 rounded-full bg-indigo-100 dark:bg-indigo-600/30 px-2 py-0.5 text-xs font-medium text-indigo-700 dark:text-indigo-300">
                        Active
                      </span>
                    )}
                  </div>
                  <div className="mt-1 flex flex-wrap gap-x-4 gap-y-0.5 pl-5">
                    {r.target_role && (
                      <p className="text-xs text-zinc-500 dark:text-zinc-400">{r.target_role}</p>
                    )}
                    <p className="text-xs text-zinc-400 dark:text-zinc-600">{formatDate(r.created_at)}</p>
                  </div>
                </div>

                {/* Right: actions */}
                <div className="flex items-center gap-1 shrink-0">
                  {!r.is_active && (
                    <button
                      onClick={() => setConsentTarget(r)}
                      disabled={activating === r.id}
                      className="h-7 rounded border border-gray-300 bg-white px-2.5 text-xs text-zinc-600 hover:text-zinc-900 disabled:opacity-40 disabled:cursor-not-allowed dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-400 dark:hover:text-zinc-100 transition-colors"
                    >
                      {activating === r.id ? 'Activating…' : 'Activate'}
                    </button>
                  )}
                  {r.is_active && r.consent_given_at && (
                    <button
                      onClick={() => setWithdrawTarget(r)}
                      disabled={withdrawing === r.id}
                      title="Withdraw AI evaluation consent"
                      className="rounded p-1.5 text-zinc-400 hover:bg-red-50 hover:text-red-500 dark:text-zinc-500 dark:hover:bg-red-950/30 dark:hover:text-red-400 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                      aria-label="Withdraw consent"
                    >
                      <ShieldOff size={13} />
                    </button>
                  )}
                  <button
                    onClick={() => openView(r)}
                    className="rounded p-1.5 text-zinc-400 hover:bg-gray-100 hover:text-zinc-700 dark:text-zinc-500 dark:hover:bg-zinc-800 dark:hover:text-zinc-200 transition-colors"
                    aria-label="View"
                  >
                    <Eye size={13} />
                  </button>
                  <button
                    onClick={() => openEdit(r)}
                    className="rounded p-1.5 text-zinc-400 hover:bg-gray-100 hover:text-zinc-700 dark:text-zinc-500 dark:hover:bg-zinc-800 dark:hover:text-zinc-200 transition-colors"
                    aria-label="Edit"
                  >
                    <Pencil size={13} />
                  </button>
                  <button
                    onClick={() => handleDelete(r)}
                    disabled={deleting === r.id}
                    className="rounded p-1.5 text-zinc-400 hover:bg-gray-100 hover:text-red-600 dark:text-zinc-500 dark:hover:bg-zinc-800 dark:hover:text-red-400 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                    aria-label="Delete"
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </>
  )
}
