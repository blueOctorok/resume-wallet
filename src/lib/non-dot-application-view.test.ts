import { describe, expect, it } from 'vitest'
import { hideDotOnlyAnswers } from '@/lib/non-dot-application-view'

// A DOT application the driver later switched to non-DOT: the DOT-only answers are still saved.
const saved = {
  form1: {
    firstName: 'Sam',
    dateOfBirth: '1980-01-01',
    socialSecurity: '123-45-6789',
    currentMailing: { street: '1 Main St', city: 'Akron', state: 'OH', zipCode: '44301', yearsAtAddress: '2' },
    previousAddresses: [{ street: '9 Old Rd' }],
    currentLicenses: [{ licenseNumber: 'X1' }],
    disqualificationHistory: { hasLicenseSuspension: 'no' },
    medicalQualification: { hasValidMedicalCertificate: 'yes' },
  },
  form2: { accidents: [] },
  form3: {
    employers: [{ name: 'Acme', subjectToFMCSR: 'yes', safetySensitiveFunction: 'yes' }],
    applicantSignature: 'Sam Driver',
    hasValidCDL: 'yes',
    fcraAcknowledgement: true,
  },
}

describe('hideDotOnlyAnswers', () => {
  it('returns a DOT application as saved', () => {
    expect(hideDotOnlyAnswers(saved, 'dot')).toBe(saved)
    expect(hideDotOnlyAnswers(saved, null)).toBe(saved)
  })

  it('drops the DOT-only answers from a non-DOT application and keeps the rest', () => {
    expect(hideDotOnlyAnswers(saved, 'non_dot')).toEqual({
      form1: {
        firstName: 'Sam',
        currentMailing: { street: '1 Main St', city: 'Akron', state: 'OH', zipCode: '44301' },
        currentLicenses: [{ licenseNumber: 'X1' }],
      },
      form2: null,
      form3: {
        employers: [{ name: 'Acme' }],
        applicantSignature: 'Sam Driver',
      },
    })
  })

  it('does not change the saved record', () => {
    hideDotOnlyAnswers(saved, 'non_dot')
    expect(saved.form1.socialSecurity).toBe('123-45-6789')
    expect(saved.form3.employers[0].subjectToFMCSR).toBe('yes')
  })

  it('copes with an application that has no answers yet', () => {
    expect(hideDotOnlyAnswers(null, 'non_dot')).toEqual({ form1: null, form2: null, form3: null })
  })
})
