import { describe, it, expect } from 'vitest'
import { formatScore, formatDuration, formatDate } from '../transforms'

describe('formatScore', () => {
  it('formats a number to one decimal place', () => expect(formatScore(85.234)).toBe('85.2'))
  it('formats zero',                          () => expect(formatScore(0)).toBe('0.0'))
  it('returns dash for null',                 () => expect(formatScore(null)).toBe('—'))
  it('returns dash for undefined',            () => expect(formatScore(undefined)).toBe('—'))
})

describe('formatDuration', () => {
  it('returns dash when completedAt is null', () =>
    expect(formatDuration('2024-01-01T10:00:00Z', null)).toBe('—'))

  it('formats seconds under 60', () =>
    expect(formatDuration('2024-01-01T10:00:00Z', '2024-01-01T10:00:45Z')).toBe('45s'))

  it('formats minutes and seconds', () =>
    expect(formatDuration('2024-01-01T10:00:00Z', '2024-01-01T10:02:30Z')).toBe('2m 30s'))

  it('formats whole minutes without seconds', () =>
    expect(formatDuration('2024-01-01T10:00:00Z', '2024-01-01T10:03:00Z')).toBe('3m'))
})

describe('formatDate', () => {
  it('returns dash for null',      () => expect(formatDate(null)).toBe('—'))
  it('returns dash for undefined', () => expect(formatDate(undefined)).toBe('—'))
  it('includes month, day, and year for valid date string', () => {
    const result = formatDate('2024-01-15T10:00:00Z')
    expect(result).toContain('Jan')
    expect(result).toContain('15')
    expect(result).toContain('2024')
  })
})
