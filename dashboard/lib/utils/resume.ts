export interface ResumeVersion {
  id: string
  resume_name: string | null
  target_role: string | null
  resume_text: string
  is_active: boolean
  created_at: string
  first_name: string | null
  last_name: string | null
  phone: string | null
  email: string | null
  linkedin_url: string | null
  github_url: string | null
  experience: string | null
  current_location: string | null
  relocation_preference: string | null
}

export interface ResumeFields {
  resume_name: string
  first_name: string
  last_name: string
  phone: string
  email: string
  linkedin_url: string
  github_url: string
  target_role: string
  experience: string
  current_location: string
  relocation_preference: string
}

export const EMPTY_FIELDS: ResumeFields = {
  resume_name: '',
  first_name: '',
  last_name: '',
  phone: '',
  email: '',
  linkedin_url: '',
  github_url: '',
  target_role: '',
  experience: '',
  current_location: '',
  relocation_preference: '',
}

export function fieldsFromResume(r: ResumeVersion): ResumeFields {
  return {
    resume_name:          r.resume_name          ?? '',
    first_name:           r.first_name           ?? '',
    last_name:            r.last_name            ?? '',
    phone:                r.phone                ?? '',
    email:                r.email                ?? '',
    linkedin_url:         r.linkedin_url         ?? '',
    github_url:           r.github_url           ?? '',
    target_role:          r.target_role          ?? '',
    experience:           r.experience           ?? '',
    current_location:     r.current_location     ?? '',
    relocation_preference: r.relocation_preference ?? '',
  }
}

export function assembleResumeText(f: ResumeFields): string {
  const lines: string[] = []

  const name = [f.first_name.trim(), f.last_name.trim()].filter(Boolean).join(' ')
  if (name)                          lines.push(`Name: ${name}`)
  if (f.phone.trim())                lines.push(`Phone: ${f.phone.trim()}`)
  if (f.email.trim())                lines.push(`Email: ${f.email.trim()}`)
  if (f.linkedin_url.trim())         lines.push(`LinkedIn: ${f.linkedin_url.trim()}`)
  if (f.github_url.trim())           lines.push(`GitHub: ${f.github_url.trim()}`)
  if (f.target_role.trim())          lines.push(`Target Role: ${f.target_role.trim()}`)
  if (f.current_location.trim())     lines.push(`Current Location: ${f.current_location.trim()}`)
  if (f.relocation_preference.trim()) lines.push(`Relocation: ${f.relocation_preference.trim()}`)

  if (f.experience.trim()) {
    lines.push('')
    lines.push('Experience:')
    lines.push(f.experience.trim())
  }

  return lines.join('\n')
}

export function validateResumeFields(f: ResumeFields): Partial<Record<keyof ResumeFields, string>> {
  const errors: Partial<Record<keyof ResumeFields, string>> = {}
  if (!f.resume_name.trim()) errors.resume_name = 'Label is required'
  if (!f.first_name.trim())  errors.first_name  = 'First name is required'
  if (!f.last_name.trim())   errors.last_name   = 'Last name is required'
  if (!f.email.trim())       errors.email       = 'Email is required'
  return errors
}
