/**
 * The two kinds of driver application.
 *
 * `dot` is the federal one (49 CFR 391.21). `non_dot` is the same forms with
 * the DOT-only parts left out, for driving jobs the DOT rules do not cover.
 * One driver has one application; its type is `driver_applications.application_type`.
 *
 * Only a `dot` application counts as the "DOT application" in a driver's
 * qualification file — see `isDotApplication` callers.
 */

export type DriverApplicationType = 'dot' | 'non_dot'

export const DEFAULT_APPLICATION_TYPE: DriverApplicationType = 'dot'

/** A type sent by a client, or undefined when it sent none (or something else). */
export function parseApplicationType(value: unknown): DriverApplicationType | undefined {
  return value === 'dot' || value === 'non_dot' ? value : undefined
}

/** Rows saved before the column existed have no type; they are DOT applications. */
export function normalizeApplicationType(value: unknown): DriverApplicationType {
  return parseApplicationType(value) ?? DEFAULT_APPLICATION_TYPE
}

export function isDotApplication(value: unknown): boolean {
  return normalizeApplicationType(value) === 'dot'
}

export function applicationTypeLabel(type: DriverApplicationType): string {
  return type === 'non_dot' ? 'Non-DOT application' : 'DOT application'
}

/** Admin lists. A row with no type has not been picked, which is not the same as DOT. */
export function applicationTypeOrUnset(value: unknown): string {
  const type = parseApplicationType(value)
  return type ? applicationTypeLabel(type) : 'Not chosen'
}

/**
 * Heading printed on the read-only copy and the PDF. Only a DOT application
 * may cite 49 CFR 391.21. A non-DOT one does not meet that rule.
 */
export function applicationDocumentTitle(type: unknown): string {
  return isDotApplication(type) ? 'DOT Application · 49 CFR 391.21' : 'Non-DOT Application'
}

/**
 * What a company is told was kept off their copy.
 *
 * A non-DOT application has no Social Security number and no date of birth,
 * so saying those were withheld describes a different document.
 */
export function withheldIdentifierCopy(type: unknown): {
  /** Banner on the on-screen copy. */
  screen: string
  /** Cover note on the PDF. */
  pdf: string
  /** Line next to the download button. */
  download: string
} {
  if (isDotApplication(type)) {
    return {
      screen:
        'SSN, date of birth, and street address are withheld. Provven decrypts them only to place a screening the driver has authorized.',
      pdf: 'Social Security number, date of birth, and street addresses are held by the driver and released only through a consented screening order.',
      download:
        'Export this copy. It carries your company name. Social Security number, date of birth, and street address stay off it.',
    }
  }
  return {
    screen:
      'Street address is withheld. Provven releases it only to place a screening the driver has authorized.',
    pdf: 'Street address is held by the driver and released only through a consented screening order.',
    download: 'Export this copy. It carries your company name. Street address stays off it.',
  }
}
