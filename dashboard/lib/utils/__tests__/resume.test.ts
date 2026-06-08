import { describe, it, expect } from 'vitest'
import { assembleResumeText, validateResumeFields, type ResumeFields } from '../resume'

const full: ResumeFields = {
  resume_name:           'SWE v1',
  first_name:            'John',
  last_name:             'Smith',
  phone:                 '+1 555 123 4567',
  email:                 'john@example.com',
  linkedin_url:          'https://linkedin.com/in/johnsmith',
  github_url:            'https://github.com/johnsmith',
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
    expect(text).toContain('Name: John Smith')
    expect(text).toContain('Phone: +1 555 123 4567')
    expect(text).toContain('Email: john@example.com')
    expect(text).toContain('LinkedIn: https://linkedin.com/in/johnsmith')
    expect(text).toContain('GitHub: https://github.com/johnsmith')
    expect(text).toContain('Target Role: Software Engineer')
    expect(text).toContain('Experience:')
    expect(text).toContain('5+ years of full-stack development.')
  })

  it('omits Phone when empty', () => {
    expect(assembleResumeText({ ...full, phone: '' })).not.toContain('Phone:')
  })

  it('omits LinkedIn when empty', () => {
    expect(assembleResumeText({ ...full, linkedin_url: '' })).not.toContain('LinkedIn:')
  })

  it('omits GitHub when empty', () => {
    expect(assembleResumeText({ ...full, github_url: '' })).not.toContain('GitHub:')
  })

  it('omits Experience section when empty', () => {
    const text = assembleResumeText({ ...full, experience: '' })
    expect(text).not.toContain('Experience:')
  })

  it('handles first name only (no last name)', () => {
    const text = assembleResumeText({ ...full, last_name: '' })
    expect(text).toContain('Name: John')
    expect(text).not.toMatch(/Name: John\s+$/)
  })

  it('handles last name only (no first name)', () => {
    const text = assembleResumeText({ ...full, first_name: '' })
    expect(text).toContain('Name: Smith')
  })

  it('omits Name line entirely when both names empty', () => {
    const text = assembleResumeText({ ...full, first_name: '', last_name: '' })
    expect(text).not.toContain('Name:')
  })

  it('trims whitespace from field values', () => {
    const text = assembleResumeText({ ...full, email: '  john@example.com  ' })
    expect(text).toContain('Email: john@example.com')
    expect(text).not.toContain('  john@example.com  ')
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

  it('requires first_name', () => {
    const e = validateResumeFields({ ...full, first_name: '' })
    expect(e.first_name).toBeTruthy()
  })

  it('requires last_name', () => {
    const e = validateResumeFields({ ...full, last_name: '' })
    expect(e.last_name).toBeTruthy()
  })

  it('requires email', () => {
    const e = validateResumeFields({ ...full, email: '' })
    expect(e.email).toBeTruthy()
  })

  it('does not require optional fields', () => {
    const e = validateResumeFields({ ...full, phone: '', linkedin_url: '', github_url: '', target_role: '', experience: '' })
    expect(e.phone).toBeFalsy()
    expect(e.linkedin_url).toBeFalsy()
    expect(e.experience).toBeFalsy()
  })
})
