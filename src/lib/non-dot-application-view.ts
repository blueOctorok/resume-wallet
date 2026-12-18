/**
 * What a non-DOT application shows on a read-only copy (on screen or PDF).
 *
 * A driver who switches from DOT to non-DOT keeps their DOT-only answers in
 * the saved record, so switching back loses nothing. Those answers are not
 * part of the non-DOT application, so every read-only copy goes through here
 * first. A DOT application passes through untouched.
 *
 * Keep these lists in step with what PersonalInfoForm1 and PersonalInfoForm3
 * hide when `applicationType` is 'non_dot'.
 */

import { isDotApplication } from '@/lib/driver-application-type'

type Json = Record<string, unknown>

const FORM1_DOT_ONLY = [
  'dateOfBirth',
  'socialSecurity',
  'previousAddresses',
  'disqualificationHistory',
  'medicalQualification',
]

const FORM3_DOT_ONLY = [
  'safetyPerformanceHistoryAcknowledgement',
  'safetyPerformanceInquiryConsent',
  'roadTestAcknowledgement',
  'hasPreviousRoadTest',
  'previousRoadTestDetails',
  'hasValidCDL',
  'fcraAcknowledgement',
]

const EMPLOYER_DOT_ONLY = ['subjectToFMCSR', 'safetySensitiveFunction']

function asObject(value: unknown): Json | null {
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as Json) : null
}

/** A copy of `source` without `keys`. The saved record is never changed. */
function omit(source: Json, keys: string[]): Json {
  return Object.fromEntries(Object.entries(source).filter(([key]) => !keys.includes(key)))
}

export function hideDotOnlyAnswers(
  applicationData: unknown,
  applicationType: unknown,
): { form1?: unknown; form2?: unknown; form3?: unknown } {
  const data = asObject(applicationData) ?? {}
  if (isDotApplication(applicationType)) return data

  const form1 = asObject(data.form1)
  const currentMailing = asObject(form1?.currentMailing)
  const form3 = asObject(data.form3)

  return {
    form1: form1 && {
      ...omit(form1, FORM1_DOT_ONLY),
      ...(currentMailing ? { currentMailing: omit(currentMailing, ['yearsAtAddress']) } : {}),
    },
    // Section 2 (driving record) does not exist on a non-DOT application.
    form2: null,
    form3: form3 && {
      ...omit(form3, FORM3_DOT_ONLY),
      ...(Array.isArray(form3.employers)
        ? {
            employers: form3.employers.map((entry) => {
              const employer = asObject(entry)
              return employer ? omit(employer, EMPLOYER_DOT_ONLY) : entry
            }),
          }
        : {}),
    },
  }
}
