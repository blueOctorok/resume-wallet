import { describe, expect, it } from 'vitest'
import {
  applicationDocumentTitle,
  applicationTypeOrUnset,
  isDotApplication,
  normalizeApplicationType,
  parseApplicationType,
  withheldIdentifierCopy,
} from '@/lib/driver-application-type'

describe('driver application type', () => {
  it('parses only the two known types', () => {
    expect(parseApplicationType('dot')).toBe('dot')
    expect(parseApplicationType('non_dot')).toBe('non_dot')
    expect(parseApplicationType('NON_DOT')).toBeUndefined()
    expect(parseApplicationType(null)).toBeUndefined()
  })

  it('reads a row with no type as a DOT application', () => {
    // Every application saved before the type existed was a DOT application.
    expect(normalizeApplicationType(null)).toBe('dot')
    expect(normalizeApplicationType(undefined)).toBe('dot')
    expect(isDotApplication(null)).toBe(true)
    expect(isDotApplication('non_dot')).toBe(false)
  })

  it('only cites 49 CFR 391.21 on a DOT application', () => {
    expect(applicationDocumentTitle('dot')).toContain('391.21')
    expect(applicationDocumentTitle(undefined)).toContain('391.21')
    expect(applicationDocumentTitle('non_dot')).toBe('Non-DOT Application')
  })

  it('does not tell a company a non-DOT application withheld a Social Security number', () => {
    expect(withheldIdentifierCopy('dot').pdf).toContain('Social Security')
    expect(withheldIdentifierCopy('non_dot').screen).not.toMatch(/SSN|Social Security|date of birth/i)
    expect(withheldIdentifierCopy('non_dot').pdf).toContain('Street address')
    expect(applicationTypeOrUnset(null)).toBe('Not chosen')
    expect(applicationTypeOrUnset('non_dot')).toBe('Non-DOT application')
  })
})
