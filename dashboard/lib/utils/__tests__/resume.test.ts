import { describe, it, expect } from 'vitest'
import { assembleResumeText, validateResumeFields, type ResumeFields } from '../resume'

const full: ResumeFields = {
  resume_name:           'SWE v1',
  target_role:           'Software Engineer',
  experience:            '5+ years of full-stack development.',
  current_location:      'Austin, TX',
  relocation_preference: 'ANYWHERE_US',
  relocation_notes:      '',
  auth_status:           'OPT_EAD',
  auth_needs_sponsorship: false,
  auth_notes:            '',
}

// ── assembleResumeText ────────────────────────────────────────────────────────

describe('assembleResumeText', () => {
  it('includes all fields when present', () => {
    const text = assembleResumeText(full)
    expect(text).toContain('Target Role: Software Engineer')
    expect(text).toContain('Experience:')
    expect(text).toContain('5+ years of full-stack development.')
  })

  it('omits Experience section when empty', () => {
    const text = assembleResumeText({ ...full, experience: '' })
    expect(text).not.toContain('Experience:')
  })

  it('omits Target Role when empty', () => {
    const text = assembleResumeText({ ...full, target_role: '' })
    expect(text).not.toContain('Target Role:')
  })
})

// ── validateResumeFields ──────────────────────────────────────────────────────

describe('validateResumeFields', () => {
  it('returns no errors for valid fields', () => {
    expect(validateResumeFields(full)).toEqual({})
  })

  it('requires resume_name', () => {
    const e = validateResumeFields({ ...full, resume_name: '' })
    expect(e.resume_name).toBeTruthy()
  })

  it('does not require optional fields', () => {
    const e = validateResumeFields({ ...full, target_role: '', experience: '' })
    expect(e.target_role).toBeFalsy()
    expect(e.experience).toBeFalsy()
  })
})
