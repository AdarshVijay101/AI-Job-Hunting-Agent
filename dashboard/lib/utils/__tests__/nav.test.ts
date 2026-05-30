import { describe, it, expect } from 'vitest'
import { isActiveRoute } from '../nav'

describe('isActiveRoute', () => {
  it('exact match returns true',          () => expect(isActiveRoute('/funnel', '/funnel')).toBe(true))
  it('different route returns false',     () => expect(isActiveRoute('/approved', '/funnel')).toBe(false))
  it('subroute of href returns true',     () => expect(isActiveRoute('/funnel/detail', '/funnel')).toBe(true))
  it('root matches only root',            () => expect(isActiveRoute('/', '/')).toBe(true))
  it('root does not match subroutes',     () => expect(isActiveRoute('/funnel', '/')).toBe(false))
  it('partial prefix does not match',     () => expect(isActiveRoute('/funnelx', '/funnel')).toBe(false))
})
