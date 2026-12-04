import { describe, expect, it, vi } from 'vitest'
import { parseAccioMvrResult } from '@/lib/accio-xml-parser'

function order(text: string, extra = ''): string {
  return `<ScreeningResults><completeOrder number="1">
    <subOrder type="MVR" filledStatus="filled" filledCode="hits">
      <dlstate>NY</dlstate>
      ${extra}
      <text>${text}</text>
    </subOrder>
  </completeOrder></ScreeningResults>`
}

const SUMMARY = `ACCIO DATA - MOTOR VEHICLE REPORT - Example
RECORD SUMMARY
2 violations and 1 reportable crash in the 3-Year period.
  Violations: 2   Suspensions: 1   Accidents: 1
VIOLATIONS & CONVICTIONS (2)
------------------------------------------------------------------------------
1. DISOBEYED TRAFFIC DEVICE
   DISOBEYED TRAFFIC DEVICE
   Violation: 2023-05-16   Convicted: 2023-06-23
   Where: EXAMPLE COUNTY, NY   Docket: 100
   ACD: M14   AVD1: MA14   State: 042
2. SPEEDING INTERMEDIATE (11-19 OVER) [COMMERCIAL]
   SI-SPEEDING INTERMEDIATE (11-19 OVER) POSTED 070 OVER 015
   Violation: 2020-09-09   Convicted: 2020-09-10   Where: UNKNOWN, PA
   Docket: Not reported
   Points: 2
   ACD: M16   State: 3112A3I
SUSPENSIONS, REVOCATIONS & DMV ACTIONS (1)
------------------------------------------------------------------------------
1. SURRENDER
   SURRENDERED ENDORSEMENTS
   Where: Wisconsin   Date: 2024-12-28   Mail Date: Not on record
   Clear Date: Not on record
   ACD: Not on record   AVD1: UH01
ACCIDENTS & CRASHES (1)
------------------------------------------------------------------------------
1. ** ACCIDENT **
   Date: 2024-02-25   Modified: Not on record   Where: EXAMPLE, WI
   Additional: PROPERTY DAMAGE
   AVD1: AA01
An accident on a driving record does NOT indicate fault unless the record
expressly states the driver was at fault.
STATE MESSAGES
------------------------------------------------------------------------------
END`

describe('parseAccioMvrResult — Accio data summary', () => {
  const parsed = parseAccioMvrResult(order(SUMMARY.replace(/&/g, '&amp;')))

  it('reads violations, accidents, and suspensions out of the text summary', () => {
    expect(parsed.violations).toEqual([
      {
        date: '20230516',
        convictionDate: '20230623',
        description: 'DISOBEYED TRAFFIC DEVICE',
        points: undefined,
        state: 'NY',
        acdCode: 'M14',
        stateCode: '042',
      },
      {
        date: '20200909',
        convictionDate: '20200910',
        description: 'SI-SPEEDING INTERMEDIATE (11-19 OVER) POSTED 070 OVER 015 [COMMERCIAL]',
        points: 2,
        state: 'PA',
        acdCode: 'M16',
        stateCode: '3112A3I',
      },
    ])
    expect(parsed.violationCount).toBe(2)
    expect(parsed.accidents).toEqual([
      { date: '20240225', description: 'PROPERTY DAMAGE' },
    ])
    expect(parsed.accidentCount).toBe(1)
    expect(parsed.suspensions).toEqual([
      {
        date: '20241228',
        reason: 'SURRENDERED ENDORSEMENTS',
        state: 'WI',
        clearedDate: undefined,
        acdCode: undefined,
        avdCode: 'UH01',
      },
    ])
    expect(parsed.suspensionCount).toBe(1)
  })

  it('does not invent rows when the summary says none', () => {
    const clear = parseAccioMvrResult(order(`ACCIO DATA - MOTOR VEHICLE REPORT - Texas
RECORD SUMMARY
No violations and no reportable crashes in the 3-Year period.
  Violations: 0   Suspensions: n/a   Accidents: 0
VIOLATIONS & CONVICTIONS (0)
------------------------------------------------------------------------------
*** NO ACTIVITY *** No records found for the covered period.
SUSPENSIONS, REVOCATIONS & DMV ACTIONS (n/a)
------------------------------------------------------------------------------
NOT REPORTED by Texas on this product.
ACCIDENTS & CRASHES (0)
------------------------------------------------------------------------------
*** NO ACTIVITY *** No records found for the covered period.`))
    expect(clear.violations ?? []).toHaveLength(0)
    expect(clear.violationCount ?? 0).toBe(0)
    expect(clear.accidents ?? []).toHaveLength(0)
    expect(clear.suspensions ?? []).toHaveLength(0)
  })

  it('keeps a structured violation tag when the summary also lists events', () => {
    const parsed = parseAccioMvrResult(order(
      SUMMARY,
      `<mvr_violation>
        <violation_type>DRIVER VIOLATION</violation_type>
        <description>FROM THE TAG</description>
        <violation_date>20240101</violation_date>
      </mvr_violation>`,
    ))
    expect(parsed.violations).toEqual([
      expect.objectContaining({ description: 'FROM THE TAG', date: '20240101' }),
    ])
    expect(parsed.violationCount).toBe(1)
    expect(parsed.accidents).toHaveLength(1)
  })

  it('warns when the heading count and the rows disagree', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    parseAccioMvrResult(order(`ACCIO DATA - MOTOR VEHICLE REPORT - Example
VIOLATIONS & CONVICTIONS (2)
------------------------------------------------------------------------------
1. SPEED
   SPEED
   Violation: 2025-02-04   Convicted: 2025-03-07
   Where: EXAMPLE, OH
   ACD: S93`))
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('heading says 2 but 1 rows'))
    warn.mockRestore()
  })
})
