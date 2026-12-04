import type { Accident, ParsedMvrResult, Suspension, Violation } from '@/lib/accio-xml-parser'

/**
 * Accio stopped sending `<mvr_violation>` around 2026-11-23. The same events
 * now live only in the `<text>` block, under headings like
 * `VIOLATIONS & CONVICTIONS (3)`. The structured tags still win when they
 * are present — this only fills a category the tag parse left empty.
 *
 * A heading count of 0 or `n/a` means "nothing in this section." `n/a` is
 * Accio saying the state did not return that product, not a clean record.
 */

const SUMMARY_MARKER = /^ACCIO DATA - MOTOR VEHICLE REPORT\b/m

const SECTION_HEADER =
  /^(VIOLATIONS & CONVICTIONS|FAILURES TO APPEAR|SUSPENSIONS, REVOCATIONS & DMV ACTIONS|ADJUDICATION WITHDRAWALS|ACCIDENTS & CRASHES|PROBATIONS|STATE MESSAGES)\s*(?:\(([^)]+)\))?\s*$/

const ITEM_START = /^(\d+)\.\s+(.*)$/

const FIELD_LABELS = [
  'Posted Speed',
  'Actual Speed',
  'Mail Date',
  'Clear Date',
  'Violation',
  'Convicted',
  'Where',
  'Docket',
  'Additional',
  'Modified',
  'Points',
  'ACD',
  'AVD1',
  'AVD2',
  'AVD3',
  'State',
  'Date',
]

const STATE_BY_NAME: Record<string, string> = {
  alabama: 'AL', alaska: 'AK', arizona: 'AZ', arkansas: 'AR', california: 'CA',
  colorado: 'CO', connecticut: 'CT', delaware: 'DE', 'district of columbia': 'DC',
  florida: 'FL', georgia: 'GA', hawaii: 'HI', idaho: 'ID', illinois: 'IL',
  indiana: 'IN', iowa: 'IA', kansas: 'KS', kentucky: 'KY', louisiana: 'LA',
  maine: 'ME', maryland: 'MD', massachusetts: 'MA', michigan: 'MI', minnesota: 'MN',
  mississippi: 'MS', missouri: 'MO', montana: 'MT', nebraska: 'NE', nevada: 'NV',
  'new hampshire': 'NH', 'new jersey': 'NJ', 'new mexico': 'NM', 'new york': 'NY',
  'north carolina': 'NC', 'north dakota': 'ND', ohio: 'OH', oklahoma: 'OK',
  oregon: 'OR', pennsylvania: 'PA', 'rhode island': 'RI', 'south carolina': 'SC',
  'south dakota': 'SD', tennessee: 'TN', texas: 'TX', utah: 'UT', vermont: 'VT',
  virginia: 'VA', washington: 'WA', 'west virginia': 'WV', wisconsin: 'WI',
  wyoming: 'WY',
}

interface SummaryItem {
  title: string
  description: string
  commercial: boolean
  fields: Record<string, string>
}

export function applyAccioDataSummary(result: ParsedMvrResult, text: string): void {
  if (!SUMMARY_MARKER.test(text)) return

  const sections = splitSections(text)

  if (!result.violations?.length) {
    const violations = parseViolations(sections.get('VIOLATIONS & CONVICTIONS'))
    if (violations.length > 0) {
      result.violations = violations
      result.violationCount = violations.length
    }
  }

  if (!result.accidents?.length) {
    const accidents = parseAccidents(sections.get('ACCIDENTS & CRASHES'))
    if (accidents.length > 0) {
      result.accidents = accidents
      result.accidentCount = accidents.length
    }
  }

  if (!result.suspensions?.length) {
    const suspensions = parseSuspensions(sections.get('SUSPENSIONS, REVOCATIONS & DMV ACTIONS'))
    if (suspensions.length > 0) {
      result.suspensions = suspensions
      result.suspensionCount = suspensions.length
    }
  }
}

function splitSections(text: string): Map<string, { declared: number | null; body: string }> {
  const sections = new Map<string, { declared: number | null; body: string }>()
  let current: { name: string; declared: number | null; lines: string[] } | null = null

  const flush = () => {
    if (!current) return
    sections.set(current.name, { declared: current.declared, body: current.lines.join('\n') })
    current = null
  }

  for (const line of text.split('\n')) {
    const header = line.match(SECTION_HEADER)
    if (header) {
      flush()
      const rawCount = header[2]?.trim().toLowerCase()
      const declared = rawCount && /^\d+$/.test(rawCount) ? Number(rawCount) : null
      current = { name: header[1], declared, lines: [] }
      continue
    }
    if (current) current.lines.push(line)
  }
  flush()
  return sections
}

function parseViolations(section: { declared: number | null; body: string } | undefined): Violation[] {
  const items = readItems(section, 'violations')
  return items.map((item) => {
    const description = itemDescription(item)
    const points = numberOrUndefined(item.fields.Points)
    return {
      date: isoToYmd(item.fields.Violation),
      convictionDate: isoToYmd(item.fields.Convicted),
      description,
      points,
      state: stateFromWhere(item.fields.Where),
      acdCode: present(item.fields.ACD),
      stateCode: present(item.fields.State),
    }
  })
}

function parseAccidents(section: { declared: number | null; body: string } | undefined): Accident[] {
  const items = readItems(section, 'accidents')
  return items.map((item) => {
    const detail = present(item.fields.Additional) ?? cleanTitle(item.title)
    return {
      date: isoToYmd(item.fields.Date),
      description: item.commercial ? `${detail} [COMMERCIAL]` : detail,
    }
  })
}

function parseSuspensions(section: { declared: number | null; body: string } | undefined): Suspension[] {
  const items = readItems(section, 'suspensions')
  return items.map((item) => ({
    date: isoToYmd(item.fields.Date),
    reason: itemDescription(item),
    state: stateFromWhere(item.fields.Where),
    clearedDate: isoToYmd(item.fields['Clear Date']),
    acdCode: present(item.fields.ACD),
    avdCode: present(item.fields.AVD1),
  }))
}

function readItems(
  section: { declared: number | null; body: string } | undefined,
  name: string,
): SummaryItem[] {
  // `0` is an empty section. `n/a` (declared null, no numbered rows) means the
  // state did not return that product — also not a list of events.
  if (!section || section.declared === 0) return []
  if (section.declared === null && !ITEM_START.test(section.body)) return []
  const items: SummaryItem[] = []
  let current: SummaryItem | null = null

  const flush = () => {
    if (current) items.push(current)
    current = null
  }

  for (const line of section.body.split('\n')) {
    if (/^-{5,}\s*$/.test(line)) continue
    const start = line.match(ITEM_START)
    if (start) {
      flush()
      const commercial = /\[COMMERCIAL\]/i.test(start[2])
      current = {
        title: start[2].replace(/\s*\[COMMERCIAL\]/i, '').trim(),
        description: '',
        commercial,
        fields: {},
      }
      continue
    }
    if (!current) continue
    if (line.trim() && !/^\s/.test(line)) {
      // The disclaimer under a section is not another row.
      flush()
      continue
    }
    const detail = line.trim()
    if (!detail) continue
    if (!current.description && !looksLikeFields(detail)) {
      current.description = detail
      continue
    }
    Object.assign(current.fields, readFields(line))
  }
  flush()

  if (section.declared !== null && section.declared !== items.length) {
    console.warn(
      `[MVR PARSE] Accio summary ${name} heading says ${section.declared} but ${items.length} rows were read.`,
    )
  }
  return items
}

function itemDescription(item: SummaryItem): string {
  const detail = item.description && item.description.toUpperCase() !== item.title.toUpperCase()
    ? item.description
    : item.title
  return item.commercial ? `${detail} [COMMERCIAL]` : detail
}

function cleanTitle(title: string): string {
  return title.replace(/\*/g, '').trim() || 'ACCIDENT'
}

function looksLikeFields(line: string): boolean {
  return FIELD_LABELS.some((label) => line.startsWith(`${label}:`))
}

function readFields(line: string): Record<string, string> {
  const labels = FIELD_LABELS.slice().sort((a, b) => b.length - a.length)
  const pattern = new RegExp(`(${labels.join('|')}):\\s*([\\s\\S]*?)(?=\\s{2,}(?:${labels.join('|')}):|$)`, 'g')
  const fields: Record<string, string> = {}
  let match: RegExpExecArray | null
  while ((match = pattern.exec(line)) !== null) {
    const value = present(match[2])
    if (value) fields[match[1]] = value
  }
  return fields
}

function present(value: string | undefined): string | undefined {
  if (!value) return undefined
  const cleaned = value.trim()
  if (/^(not on record|not reported|n\/a|none)$/i.test(cleaned)) return undefined
  return cleaned
}

function isoToYmd(value: string | undefined): string | undefined {
  const cleaned = present(value)
  const match = cleaned?.match(/^(\d{4})-(\d{2})-(\d{2})$/)
  return match ? `${match[1]}${match[2]}${match[3]}` : undefined
}

function numberOrUndefined(value: string | undefined): number | undefined {
  const cleaned = present(value)
  if (!cleaned || !/^\d+$/.test(cleaned)) return undefined
  return Number(cleaned)
}

function stateFromWhere(where: string | undefined): string | undefined {
  const cleaned = present(where)
  if (!cleaned) return undefined
  const tail = cleaned.match(/,\s*([A-Z]{2})\s*$/)
  if (tail) return tail[1]
  return STATE_BY_NAME[cleaned.toLowerCase()]
}
