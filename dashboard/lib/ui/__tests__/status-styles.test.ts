import { describe, it, expect } from 'vitest'
import { getStatusStyle, getStageStyle } from '../status-styles'

describe('getStatusStyle — final_bucket', () => {
  it('QUALIFIED returns green', () => expect(getStatusStyle('QUALIFIED')).toContain('green'))
  it('AMBIGUOUS returns amber', () => expect(getStatusStyle('AMBIGUOUS')).toContain('amber'))
  it('DISQUALIFIED returns red',  () => expect(getStatusStyle('DISQUALIFIED')).toContain('red'))
})

describe('getStatusStyle — prefilter_decision', () => {
  it('pass returns green',     () => expect(getStatusStyle('pass')).toContain('green'))
  it('ambiguous returns amber', () => expect(getStatusStyle('ambiguous')).toContain('amber'))
  it('discard returns red',    () => expect(getStatusStyle('discard')).toContain('red'))
  it('not_run returns zinc',   () => expect(getStatusStyle('not_run')).toContain('zinc'))
  it('error returns red',      () => expect(getStatusStyle('error')).toContain('red'))
})

describe('getStatusStyle — agent_status', () => {
  it('pending returns blue',     () => expect(getStatusStyle('pending')).toContain('blue'))
  it('in_progress returns amber', () => expect(getStatusStyle('in_progress')).toContain('amber'))
  it('evaluated returns green',  () => expect(getStatusStyle('evaluated')).toContain('green'))
  it('skipped returns zinc',     () => expect(getStatusStyle('skipped')).toContain('zinc'))
})

describe('getStatusStyle — fallback', () => {
  it('null returns zinc',          () => expect(getStatusStyle(null)).toContain('zinc'))
  it('undefined returns zinc',     () => expect(getStatusStyle(undefined)).toContain('zinc'))
  it('unknown value returns zinc', () => expect(getStatusStyle('something_else')).toContain('zinc'))
})

describe('getStageStyle — application_stage', () => {
  it('saved returns indigo',      () => expect(getStageStyle('saved')).toContain('indigo'))
  it('applied returns blue',      () => expect(getStageStyle('applied')).toContain('blue'))
  it('interviewing returns amber', () => expect(getStageStyle('interviewing')).toContain('amber'))
  it('offered returns green',     () => expect(getStageStyle('offered')).toContain('green'))
  it('rejected returns red',      () => expect(getStageStyle('rejected')).toContain('red'))
  it('withdrawn returns zinc',    () => expect(getStageStyle('withdrawn')).toContain('zinc'))
  it('not_applied returns zinc',  () => expect(getStageStyle('not_applied')).toContain('zinc'))
  it('unknown value returns zinc fallback', () => expect(getStageStyle('unknown')).toContain('zinc'))
  it('null returns zinc fallback', () => expect(getStageStyle(null)).toContain('zinc'))
})
