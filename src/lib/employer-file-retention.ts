/**
 * 49 CFR 391.51(c): a carrier keeps the driver qualification file for the whole
 * employment, then for three years after it ends. That is a minimum. This
 * module only decides when to *suggest* removal. It never deletes a file.
 *
 * Active drivers have no clock. Inactive drivers keep files until the end
 * date plus three years, unless someone typed a later (or earlier) retain-until
 * date. Past that date the status is "ready to dispose" and the UI asks.
 */

export const DQ_FILE_RETAIN_YEARS = 3

export type EmploymentStatus = 'active' | 'inactive'
export type FileDisposition = 'active' | 'retain' | 'ready_to_dispose'

export interface RetentionRow {
  employmentStatus: EmploymentStatus
  endedAt: string | null
  /** A date the company typed. Null means "end date plus three years". */
  retainUntilOverride: string | null
}

export interface RetentionView {
  employmentStatus: EmploymentStatus
  endedAt: string | null
  /** Calendar day the keep runs through. Null while the driver is active. */
  retainUntil: string | null
  retainUntilIsManual: boolean
  disposition: FileDisposition
  suggestDispose: boolean
}

const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/

export function isDateOnly(value: string): boolean {
  if (!DATE_ONLY.test(value)) return false
  const parsed = new Date(`${value}T00:00:00.000Z`)
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value
}

/** End date plus three years, as a calendar day in UTC. */
export function defaultRetainUntil(endedAtIso: string): string {
  const ended = new Date(endedAtIso)
  if (Number.isNaN(ended.getTime())) return ''
  const year = ended.getUTCFullYear() + DQ_FILE_RETAIN_YEARS
  const month = String(ended.getUTCMonth() + 1).padStart(2, '0')
  const day = String(ended.getUTCDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

export function retentionView(row: RetentionRow | null, now = new Date()): RetentionView {
  const endedAt = row?.endedAt ?? null
  const override = row?.retainUntilOverride ?? null
  if (row?.employmentStatus !== 'inactive' || !endedAt) {
    return {
      employmentStatus: 'active',
      endedAt: null,
      retainUntil: null,
      retainUntilIsManual: false,
      disposition: 'active',
      suggestDispose: false,
    }
  }

  const retainUntil = override || defaultRetainUntil(endedAt)
  const deadline = Date.parse(`${retainUntil}T23:59:59.999Z`)
  const ready = Number.isFinite(deadline) && now.getTime() > deadline
  return {
    employmentStatus: 'inactive',
    endedAt,
    retainUntil,
    retainUntilIsManual: Boolean(override),
    disposition: ready ? 'ready_to_dispose' : 'retain',
    suggestDispose: ready,
  }
}

/** Calendar day in UTC, so a stored date does not slip to the day before in US timezones. */
export function formatStamp(iso: string | null, withTime = false): string {
  if (!iso) return '—'
  const date = new Date(iso.length === 10 ? `${iso}T00:00:00.000Z` : iso)
  if (Number.isNaN(date.getTime())) return '—'
  const options: Intl.DateTimeFormatOptions = {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  }
  if (withTime) {
    options.hour = 'numeric'
    options.minute = '2-digit'
  }
  return new Intl.DateTimeFormat(undefined, options).format(date)
}

export function todayUtcDate(): string {
  return new Date().toISOString().slice(0, 10)
}

export const DRIVER_FILES_CHANGED = 'employer-driver-files-changed'

export function notifyDriverFilesChanged(): void {
  if (typeof window === 'undefined') return
  window.dispatchEvent(new Event(DRIVER_FILES_CHANGED))
}

/**
 * The daily job asks once per retain-until date, and only when files are still
 * there. Saving a later date clears the marker, so the new date can ask again.
 */
export function shouldPromptDisposal(
  view: RetentionView,
  promptedUntil: string | null,
  fileCount: number,
): boolean {
  if (!view.suggestDispose || !view.retainUntil || fileCount < 1) return false
  return promptedUntil?.slice(0, 10) !== view.retainUntil
}

export const DISPOSITION_LABEL: Record<FileDisposition, string> = {
  active: 'Active',
  retain: 'Retain',
  ready_to_dispose: 'Ready to remove',
}
