'use client'

import { useState } from 'react'
import {
  assembleResumeText, validateResumeFields, fieldsFromResume, EMPTY_FIELDS,
  type ResumeVersion, type ResumeFields,
} from '@/lib/utils/resume'

interface Props {
  resume?: ResumeVersion
  onSuccess: () => void
  onCancel: () => void
}

const INPUT_CLS = 'w-full rounded border border-zinc-700 bg-zinc-800 px-3 py-2 text-xs text-zinc-200 placeholder-zinc-600 focus:outline-none focus:ring-1 focus:ring-indigo-500'
const LABEL_CLS = 'block text-xs font-medium text-zinc-400 mb-1'
const ERROR_CLS = 'mt-1 text-xs text-red-400'

function Field({
  label, required, error, children,
}: { label: string; required?: boolean; error?: string; children: React.ReactNode }) {
  return (
    <div>
      <label className={LABEL_CLS}>
        {label}{required && <span className="text-red-400 ml-0.5">*</span>}
      </label>
      {children}
      {error && <p className={ERROR_CLS}>{error}</p>}
    </div>
  )
}

export function ResumeForm({ resume, onSuccess, onCancel }: Props) {
  const isEdit = !!resume
  const [fields, setFields] = useState<ResumeFields>(
    resume ? fieldsFromResume(resume) : EMPTY_FIELDS
  )
  const [errors, setErrors]     = useState<Partial<Record<keyof ResumeFields, string>>>({})
  const [apiError, setApiError] = useState<string | null>(null)
  const [saving, setSaving]     = useState(false)

  function set(key: keyof ResumeFields, value: string) {
    setFields(f => ({ ...f, [key]: value }))
    if (errors[key]) setErrors(e => ({ ...e, [key]: undefined }))
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    const errs = validateResumeFields(fields)
    if (Object.keys(errs).length > 0) { setErrors(errs); return }

    setSaving(true)
    setApiError(null)

    const url    = isEdit ? `/api/resumes/${resume.id}` : '/api/resumes'
    const method = isEdit ? 'PATCH' : 'POST'

    const res = await fetch(url, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(fields),
    })

    setSaving(false)
    if (!res.ok) {
      const body = await res.json().catch(() => ({}))
      setApiError(body.error ?? 'Something went wrong.')
      return
    }
    onSuccess()
  }

  const preview = assembleResumeText(fields)

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      {apiError && (
        <div className="rounded border border-red-800 bg-red-950/50 px-3 py-2 text-xs text-red-400">
          {apiError}
        </div>
      )}

      <Field label="Label" required error={errors.resume_name}>
        <input
          className={INPUT_CLS}
          placeholder='e.g. "SWE v2" or "ML-focused"'
          value={fields.resume_name}
          onChange={e => set('resume_name', e.target.value)}
        />
      </Field>

      <div className="grid grid-cols-2 gap-3">
        <Field label="First Name" required error={errors.first_name}>
          <input className={INPUT_CLS} value={fields.first_name} onChange={e => set('first_name', e.target.value)} />
        </Field>
        <Field label="Last Name" required error={errors.last_name}>
          <input className={INPUT_CLS} value={fields.last_name} onChange={e => set('last_name', e.target.value)} />
        </Field>
      </div>

      <Field label="Email" required error={errors.email}>
        <input type="email" className={INPUT_CLS} value={fields.email} onChange={e => set('email', e.target.value)} />
      </Field>

      <Field label="Phone">
        <input className={INPUT_CLS} placeholder="+1 555 123 4567" value={fields.phone} onChange={e => set('phone', e.target.value)} />
      </Field>

      <Field label="LinkedIn URL">
        <input className={INPUT_CLS} placeholder="https://linkedin.com/in/…" value={fields.linkedin_url} onChange={e => set('linkedin_url', e.target.value)} />
      </Field>

      <Field label="GitHub URL">
        <input className={INPUT_CLS} placeholder="https://github.com/…" value={fields.github_url} onChange={e => set('github_url', e.target.value)} />
      </Field>

      <Field label="Target Role">
        <input className={INPUT_CLS} placeholder="e.g. Software Engineer" value={fields.target_role} onChange={e => set('target_role', e.target.value)} />
      </Field>

      <Field label="Current Location">
        <input className={INPUT_CLS} placeholder="e.g. Austin, TX" value={fields.current_location} onChange={e => set('current_location', e.target.value)} />
      </Field>

      <Field label="Relocation Preferences">
        <input className={INPUT_CLS} placeholder="e.g. Open to remote or relocation to NYC, SF" value={fields.relocation_preference} onChange={e => set('relocation_preference', e.target.value)} />
      </Field>

      <Field label="Experience">
        <textarea
          rows={10}
          className={`${INPUT_CLS} resize-y`}
          placeholder="Work history, skills, projects — free text…"
          value={fields.experience}
          onChange={e => set('experience', e.target.value)}
        />
      </Field>

      {/* Preview */}
      {preview && (
        <details className="rounded border border-zinc-800">
          <summary className="cursor-pointer px-3 py-2 text-xs text-zinc-500 hover:text-zinc-300 select-none">
            Preview (what the AI sees)
          </summary>
          <pre className="px-3 pb-3 pt-1 text-xs leading-relaxed text-zinc-400 whitespace-pre-wrap">{preview}</pre>
        </details>
      )}

      <div className="flex justify-end gap-2 pt-2">
        <button
          type="button"
          onClick={onCancel}
          className="h-8 rounded border border-zinc-700 bg-zinc-800 px-3 text-xs text-zinc-400 hover:text-zinc-100 transition-colors"
        >
          Cancel
        </button>
        <button
          type="submit"
          disabled={saving}
          className="h-8 rounded bg-indigo-600 px-4 text-xs font-medium text-white hover:bg-indigo-500 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
        >
          {saving ? 'Saving…' : isEdit ? 'Save Changes' : 'Create Resume'}
        </button>
      </div>
    </form>
  )
}
