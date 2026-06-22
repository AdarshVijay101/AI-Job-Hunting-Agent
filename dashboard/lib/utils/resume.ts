export const RELOCATION_OPTIONS = [
  { value: 'ANYWHERE_US',  label: 'Open to relocate anywhere in the US' },
  { value: 'LIMITED',      label: 'Open to specific locations only' },
  { value: 'REMOTE_ONLY',  label: 'Remote only — not open to relocation' },
  { value: 'NO',           label: 'Not open to relocation' },
] as const

export type RelocationPreference = typeof RELOCATION_OPTIONS[number]['value']

export const AUTH_STATUS_OPTIONS = [
  { value: 'OPT_EAD',     label: 'OPT EAD (F-1, 12-month)' },
  { value: 'STEM_OPT',    label: 'STEM OPT Extension (24-month)' },
  { value: 'H1B',         label: 'H-1B Visa' },
  { value: 'GREEN_CARD',  label: 'Green Card / Permanent Resident' },
  { value: 'CITIZEN',     label: 'US Citizen' },
  { value: 'TN',          label: 'TN Visa (Canada / Mexico)' },
  { value: 'OTHER',       label: 'Other' },
] as const

export type AuthStatus = typeof AUTH_STATUS_OPTIONS[number]['value']

export interface WorkAuthorization {
  status: AuthStatus
  needs_sponsorship: boolean
  notes: string
}

export interface ResumeVersion {
  id: string
  resume_name: string | null
  target_role: string | null
  resume_text: string
  is_active: boolean
  created_at: string
  experience: string | null
  current_location: string | null
  relocation_preference: RelocationPreference | null
  relocation_notes: string | null
  work_authorization: WorkAuthorization | null
  consent_given_at: string | null
  consent_provider: string | null
  consent_text_version: string | null
}

export interface ResumeFields {
  resume_name: string
  target_role: string
  experience: string
  current_location: string
  relocation_preference: string
  relocation_notes: string
  auth_status: string
  auth_needs_sponsorship: boolean
  auth_notes: string
}

export const EMPTY_FIELDS: ResumeFields = {
  resume_name: '',
  target_role: '',
  experience: '',
  current_location: '',
  relocation_preference: '',
  relocation_notes: '',
  auth_status: '',
  auth_needs_sponsorship: false,
  auth_notes: '',
}

export function fieldsFromResume(r: ResumeVersion): ResumeFields {
  return {
    resume_name:           r.resume_name           ?? '',
    target_role:           r.target_role           ?? '',
    experience:            r.experience            ?? '',
    current_location:      r.current_location      ?? '',
    relocation_preference: r.relocation_preference ?? '',
    relocation_notes:      r.relocation_notes      ?? '',
    auth_status:            r.work_authorization?.status            ?? '',
    auth_needs_sponsorship: r.work_authorization?.needs_sponsorship ?? false,
    auth_notes:             r.work_authorization?.notes             ?? '',
  }
}

export function assembleResumeText(f: ResumeFields): string {
  const lines: string[] = []

  if (f.target_role.trim())  lines.push(`Target Role: ${f.target_role.trim()}`)

  const hasMetadata = f.current_location.trim() || f.relocation_preference.trim() || f.auth_status.trim()
  if (hasMetadata) {
    lines.push('')
    lines.push('PROFILE METADATA')
    if (f.current_location.trim()) lines.push(`Current Location: ${f.current_location.trim()}`)
    if (f.relocation_preference.trim()) {
      const relLabel = RELOCATION_OPTIONS.find(o => o.value === f.relocation_preference)?.label ?? f.relocation_preference
      lines.push(`Relocation Preference: ${f.relocation_preference} (${relLabel})`)
      if (f.relocation_preference === 'LIMITED' && f.relocation_notes.trim())
        lines.push(`Relocation Locations: ${f.relocation_notes.trim()}`)
    }
    if (f.auth_status.trim()) {
      const label = AUTH_STATUS_OPTIONS.find(o => o.value === f.auth_status)?.label ?? f.auth_status
      lines.push(`Work Authorization: ${label}`)
      if (needsSponsorshipField(f.auth_status))
        lines.push(`Needs H-1B Sponsorship: ${f.auth_needs_sponsorship ? 'Yes' : 'No'}`)
      if (f.auth_notes.trim()) lines.push(`Authorization Notes: ${f.auth_notes.trim()}`)
    }
  }

  if (f.experience.trim()) {
    lines.push('')
    lines.push('Experience:')
    lines.push(f.experience.trim())
  }

  return lines.join('\n')
}

const NO_SPONSORSHIP_STATUSES: AuthStatus[] = ['CITIZEN', 'GREEN_CARD']

export function needsSponsorshipField(authStatus: string): boolean {
  return !NO_SPONSORSHIP_STATUSES.includes(authStatus as AuthStatus)
}

export function validateResumeFields(f: ResumeFields): Partial<Record<keyof ResumeFields, string>> {
  const errors: Partial<Record<keyof ResumeFields, string>> = {}
  if (!f.resume_name.trim())        errors.resume_name        = 'Label is required'
  if (!f.current_location.trim())   errors.current_location   = 'Current location is required'
  if (!f.relocation_preference.trim()) errors.relocation_preference = 'Relocation preference is required'
  if (!f.auth_status.trim())        errors.auth_status        = 'Work authorization is required'
  if (f.relocation_preference === 'LIMITED' && !f.relocation_notes.trim())
    errors.relocation_notes = 'Allowed locations are required for Limited relocation'
  return errors
}
