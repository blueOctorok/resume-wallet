/**
 * Accio XML Parser
 * Parses XML results from Accio webhooks into structured data
 */

import { applyAccioDataSummary } from '@/lib/accio-data-summary'
import {
  sanitizeSubjectGender,
  sanitizeSubjectPhone,
} from '@/lib/mvr-display-sanitize'

export interface ParsedMvrResult {
  // Order Information
  orderNumber: string
  subOrderNumber: string
  remoteOrderNumber?: string
  remoteSubOrderNumber?: string
  timeOrdered?: string
  timeFilled?: string

  /**
   * The DMV's own "As of" timestamp from the report text block. Distinct from
   * `timeOrdered` / `timeFilled` (which are Accio's clock) — `dmvAsOfDate` is
   * when the **state DMV pulled the record**. Employers care about this for
   * recency ("how stale is this MVR?"). Format mirrors the source text, e.g.
   * "5/8/2026 1:10:25 PM".
   */
  dmvAsOfDate?: string

  // Subject Information (personal info from XML subject block)
  subject?: {
    firstName?: string
    middleName?: string
    lastName?: string
    nameSuffix?: string
    ssn?: string // Full SSN from XML (for parsing only, not storage)
    dateOfBirth?: string // YYYYMMDD format from XML
    email?: string
    phone?: string
    address?: string
    city?: string
    state?: string
    zip?: string
    country?: string
    gender?: string
  }

  /**
   * DMV-reported personal characteristics. These come from the text block
   * (Accio doesn't put them in structured tags) and can be missing on partial
   * fills. Sex/Weight/Eyes/Height/Hair/Donor are all best-effort — render a
   * field only when present, never fabricate. `age` is computed from `<dob>`,
   * NOT scraped from the text, so it stays accurate as time passes.
   */
  personalCharacteristics?: {
    sex?: string
    weight?: string        // raw DMV string ("165", "220 lbs") — display as-is
    height?: string        // e.g. `5' 08"`
    eyes?: string          // e.g. "BROWN", "BRO"
    hair?: string
    donor?: string         // organ donor flag — usually "Y"/blank
    age?: number           // computed from subject.dateOfBirth
  }

  /**
   * Medical examiner details from the MEDICAL EXAMINER INFORMATION text section.
   * Only populated for CDL drivers whose state includes examiner info in the report.
   */
  medicalExaminer?: {
    name?: string
    licenseNumber?: string
    licenseJurisdiction?: string
    nationalRegistryNumber?: string
    phone?: string
  }

  // License Information (from MVR subOrder - dlnum, dlstate, dlexpiration)
  licenseNumber?: string // dlnum
  licenseState?: string // dlstate
  licenseExpirationDate?: string // dlexpiration (YYYYMMDD format)
  
  // License Details (from mvr_license blocks - multiple possible)
  licenses?: MvrLicense[]
  
  // Violations & Points (from mvr_violation blocks)
  totalPoints?: number
  /**
   * Where `totalPoints` came from. 'state' = the DMV's own "TOTAL STATE
   * POINTS = N" line in the report text (authoritative current balance).
   * 'computed' = sum of per-violation points from Accio's structured tags —
   * can overstate the official balance because states age points out while
   * violations stay on the record.
   */
  totalPointsSource?: 'state' | 'computed'
  violationCount?: number
  violations?: Violation[]
  
  // Accidents (from mvr_violation blocks with violation_type DRIVER ACCIDENT/ACCD)
  accidentCount?: number
  accidents?: Accident[]
  
  // Suspensions
  suspensionCount?: number
  suspensions?: Suspension[]

  /**
   * DMV admin notices (temp licenses, etc.) Accio nests in `<mvr_violation>` with
   * `violation_type=DRIVER OTHER INFORMATION`. Key Background shows these under
   * "Additional Driver Info" — not violations.
   */
  additionalDriverInfo?: AdditionalDriverInfo[]
  
  // Medical Certificate
  medicalCertExpiration?: string
  medicalCertIssueDate?: string
  medicalCertStatus?: string
  medicalCertSelfCertification?: string // e.g., "NON-EXCEPTED INTERSTATE"
  
  // Fees
  fees?: {
    addon?: number
    adjustments?: number
    thirdparty?: number
    taxes?: number
    total?: number
  }
  
  // Status
  filledStatus?: string
  filledCode?: string
  heldForReview?: boolean
  heldForReleaseForm?: boolean

  /**
   * The state DMV's own report, verbatim (XML entities decoded, layout
   * preserved). This is the ground truth the carrier is entitled to see.
   *
   * Every other field on this interface is a *projection* of this text (or of
   * Accio's structured tags, which are themselves a projection of it), and
   * projections lose data — a MA clear date, a state disclaimer, a medical
   * restriction, an examiner specialty. For months we chased those gaps one
   * regex at a time and were always one state behind Key Background, who
   * simply print this block. So: every MVR surface renders `dmvRecordText`
   * in full, and the structured fields above are the readable summary layered
   * on top. The summary may be incomplete; the record may not be missing.
   */
  dmvRecordText?: string

  /**
   * Identity mismatch alerts Accio prints in the NOTES section, e.g.
   * "Order parameter Date of Birth (01-01-1987) did not match". These are the
   * *reason* a report comes back `filledCode="discrepancy"` — without them the
   * UI can only say "Discrepancy" and the carrier has to call to ask on what.
   */
  mismatchAlerts?: string[]

  /** DMV's "Report Clear: YES/NO" flag from the text header. */
  reportClear?: boolean

  /**
   * Name exactly as the DMV holds it (e.g. "HULME, DAVID P"). Can differ from
   * `subject` (which echoes what *we* sent in the order) — that difference is
   * often what a mismatch alert is about, so keep both.
   */
  dmvRecordName?: string

  // Raw Data
  rawXml?: string
}

export interface MvrLicense {
  issueDate?: string           // license_issue_date (YYYYMMDD) - "Issued" date
  originalIssueDate?: string   // Original issue date (YYYYMMDD) - "Orig. Issued" date
  expirationDate?: string      // license_expiration_date (YYYYMMDD)
  class?: string               // license_class (e.g., "B", "C", "D")
  classDescription?: string    // Full description (e.g., "CDL SINGLE VEH GVWR 26,001 OR MORE")
  code?: string                // license_code
  type?: string                // license_type (e.g., "COMMERCIAL", "PERSONAL")
  status?: string              // license_status (e.g., "VALID", "SUSPENDED")
  cdlStatus?: string           // Separate CDL status field
  endorsements?: string        // license_endorsements (comma-separated: Hazmat, Tanker, etc.)
  restrictions?: string        // license_restrictions (e.g., "CORR LENSES")
}

export interface Violation {
  date?: string               // Issue/violation date
  convictionDate?: string     // Conviction date (often different from issue date)
  type?: string               // Violation type code
  description?: string        // Full description (e.g., "NO OR IMPROPER LIGHTS")
  points?: number             // Points assessed
  state?: string              // State where violation occurred
  acdCode?: string            // ACD (AAMVA Code Dictionary) code (e.g., "E55")
  stateCode?: string          // State-specific code
}

/**
 * State accident records only carry a date and a description. `severity` and
 * `fault` are retained because employer-facing surfaces render columns for
 * them, but no state fill populates them — they are never inferred from the
 * description, since these rows feed DOT Form 2.
 */
export interface Accident {
  date?: string
  severity?: string
  fault?: string
  description?: string
}

export interface Suspension {
  date?: string
  reason?: string
  endDate?: string
  state?: string
  /**
   * Date the action was cleared (the "CLR/DATE" column on the DMV text table).
   * Distinct from `endDate`: a suspension can be cleared early by paying a fine
   * while its scheduled end stays blank. Lives ONLY in the text block — Accio's
   * `<mvr_violation>` has no reinstatement tag for these — so it's attached by
   * `attachSuspensionActionsFromText`. An open-looking suspension that was
   * actually cleared is exactly the kind of thing that gets a carrier on the
   * phone.
   */
  clearedDate?: string
  /** ACD code (e.g. "D56" = failure to pay fines). */
  acdCode?: string
  /** AAMVA Violation Dictionary code (e.g. "DE15"). */
  avdCode?: string
}

export interface AdditionalDriverInfo {
  date?: string
  description?: string
  type?: string
  acdCode?: string
  endDate?: string
}

type MvrEventCategory = 'violation' | 'accident' | 'suspension' | 'additional'

/**
 * Parse Accio XML result into structured data
 * Supports multiple Accio XML formats:
 * 1. <ScreeningResults><completeOrder>...</completeOrder></ScreeningResults> (full order completion)
 * 2. <postResults order="..." subOrder="...">...</postResults> (individual result notification)
 */
export function parseAccioMvrResult(xml: string): ParsedMvrResult {
  try {
    // First, check if this is a <postResults> format (simpler, used for individual results)
    // Example: <postResults order="53901" subOrder="893073" type="MVR" filledStatus="filled" filledCode="discrepancy">
    const isPostResultsFormat = xml.includes('<postResults')
    
    let orderNumber = ''
    let subOrderNumber = ''
    let orderRemoteNumber: string | undefined
    let remoteSubOrderNumber: string | undefined
    let filledStatus: string | undefined
    let filledCode: string | undefined
    let timeOrdered: string | undefined
    let timeFilled: string | undefined
    let mvrSubOrder: {
      number?: string
      remoteNumber?: string
      timeOrdered?: string
      timeFilled?: string
      filledStatus?: string
      filledCode?: string
      heldForReview?: boolean
      heldForReleaseForm?: boolean
      content?: string
    } | null = null
    
    if (isPostResultsFormat) {
      // Parse <postResults> format - order info is in the root element attributes
      // <postResults order="53901" subOrder="893073" type="MVR" filledStatus="filled" filledCode="discrepancy">
      
      // Extract the opening tag to parse attributes more reliably
      const postResultsTagMatch = xml.match(/<postResults([^>]*)>/i)
      const postResultsAttrs = postResultsTagMatch ? postResultsTagMatch[1] : ''
      
      // Parse order attribute (NOT subOrder) - use specific regex with word boundary
      const orderMatch = postResultsAttrs.match(/\border=["']([^"']+)["']/i)
      orderNumber = orderMatch ? orderMatch[1] : ''
      
      // Parse subOrder attribute separately
      const subOrderMatch = postResultsAttrs.match(/\bsubOrder=["']([^"']+)["']/i)
      subOrderNumber = subOrderMatch ? subOrderMatch[1] : ''
      
      filledStatus = extractXmlAttribute(xml, 'postResults', 'filledStatus')
      filledCode = extractXmlAttribute(xml, 'postResults', 'filledCode')
      
      // These are Accio's internal numbers - store them as remote numbers for matching
      orderRemoteNumber = orderNumber
      remoteSubOrderNumber = subOrderNumber
      
      // Time fields are still in regular tags
      timeOrdered = extractXmlValue(xml, 'time_ordered')
      timeFilled = extractXmlValue(xml, 'time_filled')
      
      console.log('[ACCIO PARSER] Detected postResults format')
      console.log('[ACCIO PARSER] postResults attrs:', postResultsAttrs)
      console.log('[ACCIO PARSER] Parsed order:', orderNumber, 'subOrder:', subOrderNumber)
    } else {
      // Parse <completeOrder> or <order> format
      // Extract order number from completeOrder - try multiple tag names
      // Priority: reference_number > number (usually contains our order number) > remote_number (Accio's internal number)
      let orderReferenceNumber = extractXmlAttribute(xml, 'completeOrder', 'reference_number')
      let orderNumberAttr = extractXmlAttribute(xml, 'completeOrder', 'number')
      orderRemoteNumber = extractXmlAttribute(xml, 'completeOrder', 'remote_number')
      
      // Fallback: try 'order' tag if 'completeOrder' doesn't exist
      if (!orderReferenceNumber && !orderNumberAttr && !orderRemoteNumber) {
        orderReferenceNumber = extractXmlAttribute(xml, 'order', 'reference_number')
        orderNumberAttr = extractXmlAttribute(xml, 'order', 'number')
        orderRemoteNumber = extractXmlAttribute(xml, 'order', 'remote_number') || extractXmlAttribute(xml, 'order', 'orderID')
      }
      
      // Also try extracting from orderInfo block (ordernumber or order_number tags)
      const orderInfoNumber = extractXmlValue(xml, 'ordernumber') || extractXmlValue(xml, 'order_number')
      
      // Use reference_number if available, otherwise use number attribute (which should contain our order number)
      // Fallback to orderInfo number, then remote_number (Accio's internal number)
      orderNumber = (orderReferenceNumber && orderReferenceNumber.trim()) 
        || (orderNumberAttr && orderNumberAttr.trim()) 
        || orderInfoNumber
        || orderRemoteNumber // Use remote_number as fallback - webhook can match by this
        || ''
      
      // Find MVR subOrder specifically - look for type="MVR" or check all subOrders
      mvrSubOrder = findMvrSubOrder(xml)
      
      // If no MVR subOrder found, try to extract from first subOrder as fallback
      if (!mvrSubOrder) {
        const firstSubOrderNumber = extractXmlAttribute(xml, 'subOrder', 'number')
        const firstSubOrderRemote = extractXmlAttribute(xml, 'subOrder', 'remote_number')
        if (firstSubOrderNumber || firstSubOrderRemote) {
          mvrSubOrder = {
            number: firstSubOrderNumber && firstSubOrderNumber.trim() ? firstSubOrderNumber : undefined,
            remoteNumber: firstSubOrderRemote
          }
        }
      }
      
      subOrderNumber = (mvrSubOrder?.number && mvrSubOrder.number.trim()) || mvrSubOrder?.remoteNumber || ''
      remoteSubOrderNumber = mvrSubOrder?.remoteNumber
      timeOrdered = mvrSubOrder?.timeOrdered || extractXmlValue(xml, 'time_ordered')
      timeFilled = mvrSubOrder?.timeFilled || extractXmlValue(xml, 'time_filled')
      filledStatus = mvrSubOrder?.filledStatus
      filledCode = mvrSubOrder?.filledCode
    }

    // Build result object. held_for_review is recorded, but a filled code is
    // still the outcome — Accio's hold only delays their postback.
    const result: ParsedMvrResult = {
      orderNumber,
      subOrderNumber,
      remoteOrderNumber: orderRemoteNumber,
      remoteSubOrderNumber,
      timeOrdered,
      timeFilled,
      filledStatus,
      filledCode,
      heldForReview: mvrSubOrder?.heldForReview ?? false,
      heldForReleaseForm: mvrSubOrder?.heldForReleaseForm ?? false,
      rawXml: xml
    }

    // Extract subject information (personal info from subject block)
    const subjectXml = extractXmlBlock(xml, 'subject')
    if (subjectXml) {
      const rawState = extractXmlValue(subjectXml, 'state')
      result.subject = {
        firstName: extractXmlValue(subjectXml, 'name_first'),
        middleName: extractXmlValue(subjectXml, 'name_middle'),
        lastName: extractXmlValue(subjectXml, 'name_last'),
        nameSuffix: extractXmlValue(subjectXml, 'name_suffix'),
        ssn: extractXmlValue(subjectXml, 'ssn'),
        dateOfBirth: extractXmlValue(subjectXml, 'dob'), // YYYYMMDD format
        email: extractXmlValue(subjectXml, 'email'),
        phone: sanitizeSubjectPhone(extractXmlValue(subjectXml, 'phone_number')),
        address: extractXmlValue(subjectXml, 'address'),
        city: extractXmlValue(subjectXml, 'city'),
        // Reject suspiciously long values — state names/codes are ≤20 chars.
        // Some XML formats nest other blocks inside <subject>, causing the generic
        // extractor to grab entire XML fragments instead of a state abbreviation.
        state: rawState && rawState.length <= 20 ? rawState : undefined,
        zip: extractXmlValue(subjectXml, 'zip'),
        country: extractXmlValue(subjectXml, 'country'),
        gender: sanitizeSubjectGender(extractXmlValue(subjectXml, 'gender'))
      }
    }

    // Extract basic license info from MVR subOrder (dlnum, dlstate, dlexpiration)
    // IMPORTANT: Extract from the MVR subOrder content, not the entire XML
    // This prevents matching wrong tags (e.g., empty dlnum in subject block)
    if (mvrSubOrder?.content) {
      result.licenseNumber = extractXmlValue(mvrSubOrder.content, 'dlnum')
      result.licenseState = extractXmlValue(mvrSubOrder.content, 'dlstate')
      result.licenseExpirationDate = extractXmlValue(mvrSubOrder.content, 'dlexpiration') // YYYYMMDD format
    } else {
      // Fallback: try to extract from entire XML (but this is less reliable)
      result.licenseNumber = extractXmlValue(xml, 'dlnum')
      result.licenseState = extractXmlValue(xml, 'dlstate')
      result.licenseExpirationDate = extractXmlValue(xml, 'dlexpiration') // YYYYMMDD format
    }

    // Extract mvr_license blocks (can be multiple)
    result.licenses = extractMvrLicenses(xml)

    // Accio puts violations, accidents, suspensions, and admin notices in
    // `<mvr_violation>` blocks — route by violation_type so employers only see
    // true violations.
    const classified = extractClassifiedMvrEvents(xml)
    result.violations = classified.violations
    result.violationCount = classified.violations.length
    result.additionalDriverInfo = classified.additionalDriverInfo

    // Calculate total points from true violations only. May be overridden below
    // by the state's own "TOTAL STATE POINTS = N" line when the report prints one.
    if (result.violations.length > 0) {
      result.totalPoints = result.violations.reduce((sum, v) => sum + (v.points || 0), 0)
      result.totalPointsSource = 'computed'
    }

    result.accidents = classified.accidents
    result.accidentCount = classified.accidents.length

    // Standalone `<mvr_suspension>` tags plus suspensions reclassified from
    // `<mvr_violation>` (common on IL fills).
    result.suspensions = dedupeSuspensions([
      ...extractMvrSuspensions(xml),
      ...classified.suspensionsFromBlocks,
    ])
    result.suspensionCount = result.suspensions.length

    // Extract fees (from fees block within subOrder)
    const feesXml = extractXmlBlock(xml, 'fees')
    if (feesXml) {
      const addon = extractXmlValue(feesXml, 'addon')
      const adjustments = extractXmlValue(feesXml, 'adjustments')
      const thirdparty = extractXmlValue(feesXml, 'thirdparty')
      const taxes = extractXmlValue(feesXml, 'taxes')
      const total = extractXmlValue(feesXml, 'total')
      
      if (addon || adjustments || thirdparty || taxes) {
        result.fees = {
          addon: addon ? parseFloat(addon) : undefined,
          adjustments: adjustments ? parseFloat(adjustments) : undefined,
          thirdparty: thirdparty ? parseFloat(thirdparty) : undefined,
          taxes: taxes ? parseFloat(taxes) : undefined,
          total: total ? parseFloat(total) : undefined
        }
      }
    }

    // Medical certificate info (only meaningful for CDL drivers — DOT med card
    // is required for CMV operators per 49 CFR §391.41-43).
    //
    // Two-step extract:
    //   1. Try Accio's structured tags (some states populate them directly).
    //   2. If absent, fall back to the human-readable text block — but ONLY
    //      after scoping to the "MEDICAL CERTIFICATE INFORMATION" section.
    //      A previous version ran the regexes against the entire text block,
    //      which on Class D drivers (no med cert) silently grabbed the
    //      LICENSE's "Status: VALID" and labelled it the med cert status.
    //      See `extractMedicalInfoFromText` for details.
    const rawStructuredStatus = extractXmlValue(xml, 'medical_cert_status')
    const rawStructuredExpiration = extractXmlValue(xml, 'medical_cert_expiration')
    if (isMeaningfulMedCertStatus(rawStructuredStatus)) {
      result.medicalCertStatus = rawStructuredStatus
    }
    if (rawStructuredExpiration) {
      result.medicalCertExpiration = rawStructuredExpiration
    }

    if (!result.medicalCertExpiration || !result.medicalCertStatus) {
      try {
        const textBlock = extractXmlValue(xml, 'text')
        if (textBlock) {
          const medicalInfo = extractMedicalInfoFromText(textBlock)
          if (medicalInfo.expiration && !result.medicalCertExpiration) {
            result.medicalCertExpiration = medicalInfo.expiration
          }
          if (medicalInfo.status && !result.medicalCertStatus) {
            result.medicalCertStatus = medicalInfo.status
          }
          if (medicalInfo.issueDate && !result.medicalCertIssueDate) {
            result.medicalCertIssueDate = medicalInfo.issueDate
          }
          if (medicalInfo.selfCertification && !result.medicalCertSelfCertification) {
            result.medicalCertSelfCertification = medicalInfo.selfCertification
          }
        }
      } catch (textParseError) {
        // Non-critical — log and continue. The structured tags above (when
        // present) are the canonical source; the text block is only a fallback
        // for state DMVs that don't populate structured fields.
        console.warn('[ACCIO PARSER] Could not parse medical info from text block:', textParseError)
      }
    }

    // Personal characteristics + DMV "As of" date + per-license CDL status all
    // live ONLY in the text block — Accio doesn't expose them as structured
    // tags. Same scoping discipline as the medical extractor: be defensive
    // (text can be empty / partial) and never fabricate values.
    try {
      const mvrTextBlock = mvrSubOrder?.content
        ? extractXmlValue(mvrSubOrder.content, 'text')
        : extractXmlValue(xml, 'text')
      if (mvrTextBlock) {
        // Keep the DMV record itself. Everything below this line is a lossy
        // summary of it — see the `dmvRecordText` doc comment.
        result.dmvRecordText = mvrTextBlock
        result.dmvRecordName = extractDmvRecordNameFromText(mvrTextBlock)
        result.reportClear = extractReportClearFromText(mvrTextBlock)
        const alerts = extractMismatchAlertsFromText(mvrTextBlock)
        if (alerts.length > 0) result.mismatchAlerts = alerts

        // Clear dates for suspensions exist only in the text table.
        if (result.suspensions.length > 0) {
          result.suspensions = attachSuspensionActionsFromText(result.suspensions, mvrTextBlock)
        }

        const characteristics = extractPersonalCharacteristicsFromText(mvrTextBlock)
        // Compute age from DOB (subject.dateOfBirth = YYYYMMDD) so it stays
        // current — using the text's "AGE: 56" would go stale.
        const age = computeAgeFromYmd(result.subject?.dateOfBirth)
        if (
          characteristics.sex ||
          characteristics.weight ||
          characteristics.height ||
          characteristics.eyes ||
          characteristics.hair ||
          characteristics.donor ||
          age !== undefined
        ) {
          result.personalCharacteristics = { ...characteristics, age }
        }

        const asOf = extractAsOfDateFromText(mvrTextBlock)
        if (asOf) result.dmvAsOfDate = asOf

        // The DMV's own printed point total is authoritative — prefer it over
        // our per-violation sum (which can include aged-out points).
        const statePoints = extractTotalStatePointsFromText(mvrTextBlock)
        if (statePoints !== undefined) {
          result.totalPoints = statePoints
          result.totalPointsSource = 'state'
        }

        // Promote text-block "CDL Status" onto the primary license when the
        // structured `<cdl_status>` tag is absent (most states leave it blank).
        const cdlStatus = extractCdlStatusFromText(mvrTextBlock)
        if (cdlStatus && result.licenses && result.licenses.length > 0 && !result.licenses[0].cdlStatus) {
          result.licenses[0].cdlStatus = cdlStatus
        }

        // Text-block license fallback: some states don't emit `<mvr_license>`
        // XML blocks but do include structured license info in the text.
        if (!result.licenses || result.licenses.length === 0) {
          const textLicenses = extractLicensesFromText(mvrTextBlock)
          if (textLicenses.length > 0) result.licenses = textLicenses
        }

        // Text-block endorsement fallback: when XML `<license_endorsements>` is
        // empty, pull from the ENDORSEMENTS section of the text report.
        if (result.licenses && result.licenses.length > 0 && !result.licenses[0].endorsements) {
          const textEndorsements = extractEndorsementsFromText(mvrTextBlock)
          if (textEndorsements) result.licenses[0].endorsements = textEndorsements
        }

        // NJ (and any fill that uses Accio's labeled summary instead of
        // `<mvr_license>` / `<mvr_violation>`) still has the facts in `<text>`.
        applyNarrativeMvrSummary(result, mvrTextBlock)
        // After 2026-11-23 Accio dropped `<mvr_violation>` and lists the
        // events in this text summary instead. Tags still win when present.
        applyAccioDataSummary(result, mvrTextBlock)

        // Medical examiner info lives only in the text block.
        const examiner = extractMedicalExaminerFromText(mvrTextBlock)
        if (examiner) result.medicalExaminer = examiner
      }
    } catch (textParseError) {
      console.warn('[ACCIO PARSER] Could not parse personal/asof/cdl from text block:', textParseError)
    }

    // Parity tripwire. The verbatim record is now the contract with carriers;
    // a filled MVR with structured data but no text block means we'd render a
    // summary with nothing underneath it. Say so loudly instead of silently.
    if (!result.dmvRecordText && (result.licenses?.length || result.violations?.length)) {
      console.warn(
        `[MVR PARITY] Order ${result.orderNumber || '?'}: structured MVR data present but no DMV <text> block — ` +
          'report will lack the verbatim record.',
      )
    }

    return result
  } catch (error: any) {
    console.error('[ACCIO PARSER] Error parsing XML:', error?.message || error)
    console.error('[ACCIO PARSER] Error stack:', error?.stack)
    console.error('[ACCIO PARSER] XML sample (first 500 chars):', xml?.substring(0, 500))
    throw new Error(`Failed to parse Accio XML result: ${error?.message || 'Unknown error'}`)
  }
}

/**
 * Decode the five predefined XML entities. Accio escapes report text (e.g.
 * "COMBINE VEH &gt; 26K"), so every extracted value must be decoded before
 * storage/display. `&amp;` is decoded LAST so "&amp;gt;" doesn't double-decode.
 */
function decodeXmlEntities(value: string): string {
  return value
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&')
}

/**
 * Build the opening-tag part of a tag regex.
 *
 * Two collision bugs this guards against (both seen in production payloads):
 *  1. Prefix collision — `<name_last[^>]*>` also matched `<name_lastmaiden/>`,
 *     capturing everything between it and the REAL `</name_last>` (a wall of
 *     raw XML leaked into names/cities). The `(?:\\s[^>]*)?` requires the tag
 *     name to be followed by whitespace (attributes) or `>` — never more letters.
 *  2. Self-closing collision — `<dlexpiration/>` matched as an *opening* tag,
 *     capturing until a later real `<dlexpiration>...</dlexpiration>`. Requiring
 *     whitespace-or-`>` after the name still allows `<tag attr="x">` but a bare
 *     `<tag/>` can only match via the explicit self-closing alternative below,
 *     which callers treat as "no value".
 */
function openingTag(tagName: string): string {
  return `<${tagName}(?:\\s[^>]*[^/>])?>`
}

/**
 * Extract value from XML tag. Self-closing tags (`<tag/>`) and absent tags
 * both return undefined. Values are entity-decoded.
 */
function extractXmlValue(xml: string, tagName: string): string | undefined {
  const regex = new RegExp(`${openingTag(tagName)}([\\s\\S]*?)</${tagName}\\s*>`, 'i')
  const match = xml.match(regex)
  if (match && match[1]) {
    const value = decodeXmlEntities(match[1].trim())
    return value || undefined
  }
  return undefined
}

/**
 * Find MVR subOrder in XML - looks for type="MVR" or matches by description
 * Returns subOrder info including number/remote_number with proper fallback
 */
function findMvrSubOrder(xml: string): {
  number?: string
  remoteNumber?: string
  timeOrdered?: string
  timeFilled?: string
  filledStatus?: string
  filledCode?: string
  heldForReview?: boolean
  heldForReleaseForm?: boolean
  content?: string // The subOrder XML content for extracting dlnum/dlstate
} | null {
  // Match all subOrder tags (`(\s...)?` boundary prevents prefix collisions)
  const subOrderRegex = /<subOrder(\s[^>]*)?>([\s\S]*?)<\/subOrder>/gi
  let match
  
  while ((match = subOrderRegex.exec(xml)) !== null) {
    const attributes = match[1] ?? ''
    const content = match[2]
    
    // Check if this is an MVR subOrder by type attribute
    const typeMatch = attributes.match(/type=["']([^"']*)["']/i)
    const type = typeMatch ? typeMatch[1].toUpperCase() : ''
    
    // Check description for MVR indicators
    const descMatch = attributes.match(/description=["']([^"']*)["']/i)
    const description = descMatch ? descMatch[1].toUpperCase() : ''
    
    // Also check content for MVR indicators (dlnum, dlstate are MVR-specific)
    const hasMvrContent = content.includes('<dlnum>') || content.includes('<dlstate>')
    
    // If this looks like an MVR subOrder (type="MVR" or has MVR content/description)
    if (type === 'MVR' || hasMvrContent || description.includes('MVR') || description.includes('MOTOR VEHICLE')) {
      // Extract number and remote_number
      const numberMatch = attributes.match(/number=["']([^"']*)["']/i)
      const number = numberMatch ? numberMatch[1].trim() : ''
      
      const remoteNumberMatch = attributes.match(/remote_number=["']([^"']*)["']/i)
      const remoteNumber = remoteNumberMatch ? remoteNumberMatch[1].trim() : undefined
      
      // Extract other attributes
      const filledStatusMatch = attributes.match(/filledStatus=["']([^"']*)["']/i)
      const filledCodeMatch = attributes.match(/filledCode=["']([^"']*)["']/i)
      const heldForReviewMatch = attributes.match(/held_for_review=["']([^"']*)["']/i)
      const heldForReleaseMatch = attributes.match(/held_for_release_form=["']([^"']*)["']/i)
      
      // Extract time values from content
      const timeOrdered = extractXmlValue(content, 'time_ordered')
      const timeFilled = extractXmlValue(content, 'time_filled')
      
      return {
        number: number || undefined, // Return undefined if empty, not empty string
        remoteNumber,
        timeOrdered,
        timeFilled,
        filledStatus: filledStatusMatch ? filledStatusMatch[1] : undefined,
        filledCode: filledCodeMatch ? filledCodeMatch[1] : undefined,
        heldForReview: heldForReviewMatch ? heldForReviewMatch[1] === 'Y' : false,
        heldForReleaseForm: heldForReleaseMatch ? heldForReleaseMatch[1] === 'Y' : false,
        content // Return the subOrder content so we can extract dlnum/dlstate from it
      }
    }
  }
  
  // If no MVR subOrder found by type/description, return null
  // The caller should handle this case
  return null
}

/**
 * Extract attribute value from XML tag
 */
function extractXmlAttribute(xml: string, tagName: string, attributeName: string): string | undefined {
  // Tag name must be followed by whitespace (same prefix guard as openingTag),
  // and the attribute name must be preceded by space/quote so "order" never
  // matches "subOrder" or partial attribute names.
  const regex = new RegExp(`<${tagName}\\s(?:[^>]*[\\s"'])?${attributeName}=["']([^"']*)["']`, 'i')
  const match = xml.match(regex)
  return match ? decodeXmlEntities(match[1].trim()) : undefined
}

/**
 * Extract XML block (content between opening and closing tags).
 * Content is returned raw (NOT entity-decoded) — callers run extractXmlValue
 * on it, and decoding here would corrupt nested tag boundaries.
 */
function extractXmlBlock(xml: string, tagName: string): string | undefined {
  const regex = new RegExp(`${openingTag(tagName)}([\\s\\S]*?)</${tagName}\\s*>`, 'i')
  const match = xml.match(regex)
  return match ? match[1] : undefined
}

/**
 * Extract all mvr_license blocks from XML
 * Based on real MVR XML structure from Accio:
 * <mvr_license>
 *   <license_issue_date>20250113</license_issue_date>
 *   <license_orig_issue>10/07/2019</license_orig_issue>
 *   <license_expiration_date>20271001</license_expiration_date>
 *   <license_class>B - CDL SINGLE VEH GVWR 26,001 OR MORE,UNDER 10K TOW</license_class>
 *   <license_code>REGULAR CDL LICENSE</license_code>
 *   <license_type>COMMERCIAL</license_type>
 *   <license_status>VAL-VALID</license_status>
 *   <license_restrictions>CORR LENSES</license_restrictions>
 * </mvr_license>
 */
function extractMvrLicenses(xml: string): MvrLicense[] {
  const licenses: MvrLicense[] = []
  
  // Match all <mvr_license> blocks
  const licenseRegex = /<mvr_license(?:\s[^>]*)?>([\s\S]*?)<\/mvr_license>/gi
  let match
  
  while ((match = licenseRegex.exec(xml)) !== null) {
    const licenseXml = match[1]
    
    // Get the full class string (e.g., "B - CDL SINGLE VEH GVWR 26,001 OR MORE,UNDER 10K TOW")
    const fullClass = extractXmlValue(licenseXml, 'license_class')
    const licenseCode = extractXmlValue(licenseXml, 'license_code')

    // Parse class letter and description. Two state formats exist:
    //   Combined  (OH-style): <license_class>B - CDL SINGLE VEH...</license_class>
    //   Split     (NC-style): <license_class>COMBINE VEH > 26K...</license_class>
    //                         <license_code>A</license_code>
    // For split format the letter lives in license_code and license_class is
    // pure description — without this branch the UI showed "Class COMBINE VEH..."
    // with a "C" icon instead of "Class A".
    let classLetter = ''
    let classDescription = ''
    if (fullClass) {
      const classParts = fullClass.split(' - ')
      classLetter = classParts[0]?.trim() || fullClass
      classDescription = classParts.slice(1).join(' - ').trim() || ''
    }
    const isSingleLetter = (v: string | undefined): v is string => !!v && /^[A-Z]$/i.test(v.trim())
    if (!isSingleLetter(classLetter) && isSingleLetter(licenseCode)) {
      classDescription = classDescription || classLetter
      classLetter = licenseCode.trim().toUpperCase()
    }
    
    // Get original issue date - Accio uses "license_orig_issue" in MM/DD/YYYY format
    const origIssue = extractXmlValue(licenseXml, 'license_orig_issue')
    let originalIssueDateFormatted = origIssue
    // Convert MM/DD/YYYY to YYYYMMDD for consistency
    if (origIssue && origIssue.includes('/')) {
      const parts = origIssue.split('/')
      if (parts.length === 3) {
        originalIssueDateFormatted = `${parts[2]}${parts[0].padStart(2, '0')}${parts[1].padStart(2, '0')}`
      }
    }
    
    const license: MvrLicense = {
      issueDate: extractXmlValue(licenseXml, 'license_issue_date'),
      originalIssueDate: originalIssueDateFormatted,
      expirationDate: extractXmlValue(licenseXml, 'license_expiration_date'),
      class: classLetter,
      classDescription: classDescription,
      code: extractXmlValue(licenseXml, 'license_code'),
      type: extractXmlValue(licenseXml, 'license_type'),
      status: extractXmlValue(licenseXml, 'license_status'),
      cdlStatus: extractXmlValue(licenseXml, 'cdl_status'),
      endorsements: extractXmlValue(licenseXml, 'license_endorsements'),
      restrictions: extractXmlValue(licenseXml, 'license_restrictions')
    }
    
    // Only add if we have at least a class or type
    if (license.class || license.type || license.status) {
      licenses.push(license)
    }
  }
  
  return licenses
}

/**
 * `violation_type` values Accio has actually sent that legitimately belong in
 * "Additional Driver Info". This exists purely so the catch-all below can tell
 * "a DMV record type we've seen and deliberately treat as informational" apart
 * from "a value we've never seen" — the latter gets logged.
 *
 * Accidents hid in the catch-all for two years because those two cases were
 * indistinguishable. Add a type here only after deciding it really is
 * informational; if it represents an adverse action or an event a carrier must
 * see, give it a real category instead.
 */
const KNOWN_ADDITIONAL_VIOLATION_TYPES = new Set([
  'DRIVER ACTION',
  'DRIVER ADMINISTRATIVE',
  'DRIVER ADSAS',
  'DRIVER CANCELLATION',
  'DRIVER CORRESPONDENCE',
  'DRIVER DISQUALIFICATION',
  'DISQUALIFICATION',
  'DRIVER ID CARD',
  'DRIVER IMPROVEMENT',
  'DRIVER PERMIT',
  'DRIVER POINT CREDIT',
  'DRIVER PROBATION',
  'DRIVER PROGRAM ACTIVITY',
  'DRIVER REINSTATE',
  'DRIVER RESTORATION',
  'DRIVER REVOCATION',
  'REVOCATION',
  'DRIVER WITHDRAWAL',
  'WITHDRAWAL',
  'DEPARTMENTAL',
  'SURRENDER',
])

/**
 * Route Accio `<mvr_violation>` blocks to the category Key Background uses on
 * employer reports. Only `DRIVER VIOLATION` / `VIOL` are true violations —
 * accidents, suspensions, and temp-license admin notices must not inflate
 * violation counts.
 */
function classifyMvrViolationCategory(
  violationType?: string,
  acdCode?: string,
  description?: string,
): MvrEventCategory {
  const t = (violationType ?? '').trim().toUpperCase()
  const acd = (acdCode ?? '').trim().toUpperCase()
  const desc = (description ?? '').trim().toUpperCase()

  if (t === 'DRIVER VIOLATION' || t === 'VIOL') return 'violation'

  // Accio never sends a dedicated accident element — accidents arrive as
  // `<mvr_violation>` with violation_type `DRIVER ACCIDENT` (most states) or
  // `ACCD` (OH/IL-style fills). Classify on violation_type only: the ACD code
  // on these records is inconsistent (ACC, U32, U33, D45, E70, M14, N50, or
  // empty), and a state that codes a crash as a moving violation sends
  // `DRIVER VIOLATION` with ACD `ACC` — that must stay a violation, which is
  // why this check sits after the violation check above.
  if (t === 'DRIVER ACCIDENT' || t === 'ACCD' || t.includes('ACCIDENT')) {
    return 'accident'
  }

  if (
    t === 'DRIVER SUSPENSION' ||
    t.includes('FR FUTURE PROOF') ||
    t.includes('FR INSURANCE') ||
    t.includes('FINANCIAL RESPONSIBILITY') ||
    (t.includes('SUSPENSION') && !t.includes('VIOLATION'))
  ) {
    return 'suspension'
  }

  if (t.includes('OTHER INFORMATION') || t === 'INFO') return 'additional'

  if (acd === 'ACCA') return 'suspension'
  if (acd === 'INFO') {
    // IL puts FR future-proof filings under Suspensions even when ACD is INFO.
    if (
      desc.includes('F.R.') ||
      desc.includes('FR ') ||
      desc.includes('FINANCIAL RESPONSIBILITY') ||
      t.includes('FR ')
    ) {
      return 'suspension'
    }
    return 'additional'
  }

  // Legacy payloads without violation_type — infer from ACD when possible.
  if (!t && acd && /^S\d/.test(acd)) return 'violation'
  if (!t && acd) return 'violation'

  if (t.includes('VIOLATION')) return 'violation'
  if (t.includes('OTHER') || t.includes('INFORMATION') || t.includes('ADMIN')) {
    return 'additional'
  }

  // Unrecognized types: still don't inflate the employer-facing violation
  // count, but say so out loud. A new DMV record type landing here silently is
  // exactly how accidents went missing — this log is the tripwire.
  if (t && !KNOWN_ADDITIONAL_VIOLATION_TYPES.has(t)) {
    console.warn(
      `[MVR PARSE] Unrecognized violation_type "${t}" (ACD "${acd || '-'}") ` +
        `filed as additionalDriverInfo — confirm it isn't an accident, suspension, or violation.`,
    )
  }

  return 'additional'
}

function parseMvrViolationPoints(violationXml: string): number | undefined {
  const vendorPoints = extractXmlValue(violationXml, 'vendor_points')
  const statePoints = extractXmlValue(violationXml, 'state_points')
  const pointsStr = extractXmlValue(violationXml, 'points')
  const raw = vendorPoints || statePoints || pointsStr
  if (!raw) return undefined
  const points = parseInt(raw, 10)
  return Number.isNaN(points) ? undefined : points
}

function extractClassifiedMvrEvents(xml: string): {
  violations: Violation[]
  accidents: Accident[]
  suspensionsFromBlocks: Suspension[]
  additionalDriverInfo: AdditionalDriverInfo[]
} {
  const violations: Violation[] = []
  const accidents: Accident[] = []
  const suspensionsFromBlocks: Suspension[] = []
  const additionalDriverInfo: AdditionalDriverInfo[] = []

  const regex = /<mvr_violation(?:\s[^>]*)?>([\s\S]*?)<\/mvr_violation>/gi
  let match
  while ((match = regex.exec(xml)) !== null) {
    const violationXml = match[1]

    const violationDate = extractXmlValue(violationXml, 'violation_date')
      || extractXmlValue(violationXml, 'issue_date')
      || extractXmlValue(violationXml, 'date')
    const convictionDate = extractXmlValue(violationXml, 'conviction_date')
      || extractXmlValue(violationXml, 'disposed_date')
    const reinstatementDate = extractXmlValue(violationXml, 'reinstatement_date')
      || extractXmlValue(violationXml, 'end_date')
    const violationType = extractXmlValue(violationXml, 'violation_type')
      || extractXmlValue(violationXml, 'type')
    const description = extractXmlValue(violationXml, 'description')
      || extractXmlValue(violationXml, 'state_description')
      || extractXmlValue(violationXml, 'violation_description')
    const acdCode = extractXmlValue(violationXml, 'acd_code')
      || extractXmlValue(violationXml, 'ACD')
      || extractXmlValue(violationXml, 'aamva_code')
    const stateCode = extractXmlValue(violationXml, 'state_code')
      || extractXmlValue(violationXml, 'local_code')
    const state = extractXmlValue(violationXml, 'state')
      || extractXmlValue(violationXml, 'state_of_violation')
      || extractXmlValue(violationXml, 'jurisdiction')

    if (!violationDate && !description && !violationType) continue

    const category = classifyMvrViolationCategory(violationType, acdCode, description)

    switch (category) {
      case 'violation':
        violations.push({
          date: violationDate,
          convictionDate,
          type: violationType,
          description,
          points: parseMvrViolationPoints(violationXml),
          state,
          acdCode,
          stateCode,
        })
        break
      case 'accident':
        // `severity` and `fault` stay undefined: state accident records carry
        // only a date and a description. Deriving at-fault or injury counts
        // from description text would put a guess into DOT Form 2, so those
        // fields are left blank for the driver to complete.
        accidents.push({
          date: violationDate,
          description,
        })
        break
      case 'suspension':
        suspensionsFromBlocks.push({
          date: violationDate,
          reason: description,
          endDate: reinstatementDate,
          state,
          acdCode: acdCode || stateCode,
          avdCode: extractXmlValue(violationXml, 'avd_code'),
        })
        break
      case 'additional':
        additionalDriverInfo.push({
          date: violationDate,
          description,
          type: violationType,
          acdCode,
          endDate: reinstatementDate,
        })
        break
    }
  }

  return { violations, accidents, suspensionsFromBlocks, additionalDriverInfo }
}

function dedupeSuspensions(items: Suspension[]): Suspension[] {
  const seen = new Set<string>()
  return items.filter((item) => {
    const key = `${item.date ?? ''}|${item.reason ?? ''}|${item.endDate ?? ''}`
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
}

/**
 * Extract all mvr_suspension blocks from XML
 * Based on real MVR report structure - suspensions may include date, reason, end date, state
 */
function extractMvrSuspensions(xml: string): Suspension[] {
  const suspensions: Suspension[] = []
  
  // Try multiple tag patterns that Accio might use
  const tagPatterns = [
    /<mvr_suspension(?:\s[^>]*)?>([\s\S]*?)<\/mvr_suspension>/gi,
    /<suspension(?:\s[^>]*)?>([\s\S]*?)<\/suspension>/gi,
    /<SUSPENSION(?:\s[^>]*)?>([\s\S]*?)<\/SUSPENSION>/gi,
    /<license_suspension(?:\s[^>]*)?>([\s\S]*?)<\/license_suspension>/gi
  ]
  
  for (const regex of tagPatterns) {
    let match
    while ((match = regex.exec(xml)) !== null) {
      const suspensionXml = match[1]
      
      // Try multiple field name variations
      const suspension: Suspension = {
        date: extractXmlValue(suspensionXml, 'suspension_date')
          || extractXmlValue(suspensionXml, 'start_date')
          || extractXmlValue(suspensionXml, 'date')
          || extractXmlValue(suspensionXml, 'effective_date'),
        reason: extractXmlValue(suspensionXml, 'reason')
          || extractXmlValue(suspensionXml, 'suspension_reason')
          || extractXmlValue(suspensionXml, 'description'),
        endDate: extractXmlValue(suspensionXml, 'end_date')
          || extractXmlValue(suspensionXml, 'reinstatement_date')
          || extractXmlValue(suspensionXml, 'expiration_date'),
        state: extractXmlValue(suspensionXml, 'state')
          || extractXmlValue(suspensionXml, 'state_code')
      }
      
      // Only add if we have at least some data
      if (suspension.date || suspension.reason) {
        suspensions.push(suspension)
      }
    }
  }
  
  return suspensions
}

/**
 * Allow-list of status values that mean "this driver actually has a real DOT
 * medical certificate." Conservative on purpose — we'd rather hide a med cert
 * we don't recognize than display the LICENSE's `Status: VALID` as a med card
 * (the original Class D bug). Add new vocab here as we see it from real
 * Accio fills.
 *
 * NOT in this set on purpose:
 *  - "VALID" / "SUSPENDED" / "REVOKED" / "CANCELLED" / "EXPIRED" — those are
 *    license statuses, not med cert statuses. If they show up in the med cert
 *    field it's the bug we're patching.
 *  - "NOT CERTIFIED" / "NOT REQUIRED" / "NONE" / "N/A" / "UNKNOWN" — Class D
 *    and other non-CDL drivers.
 */
const VALID_MED_CERT_STATUSES = new Set([
  'CERTIFIED',
  'EXEMPT',
  'EXEMPT INTRASTATE',
  'EXEMPT INTERSTATE',
  'VOLUNTARY',
])

// Plain boolean return (not a type predicate) on purpose: a non-meaningful
// status is still a string, so we don't want callers' `else` branches to
// narrow `status` to `never`.
function isMeaningfulMedCertStatus(value: string | null | undefined): boolean {
  if (!value) return false
  const normalized = value.trim().toUpperCase()
  if (!normalized) return false
  if (VALID_MED_CERT_STATUSES.has(normalized)) return true
  // Heuristic: anything starting with "CERT" (CERTIFIED, CERTIFICATE ON FILE,
  // CERTIFIED-MEDICAL VARIANCE, etc.) is med cert vocabulary. Pulled out so
  // we don't have to keep enumerating every state's exact phrasing.
  return normalized.startsWith('CERT')
}

/**
 * True iff this driver has a real DOT medical certificate on file. Use this
 * to gate the entire "Medical Certificate" section in the UI and PDF — for
 * Class D / non-CDL drivers (and existing rows with bogus "VALID" data left
 * over from the May 2026 parser bug), this returns false so the section is
 * hidden instead of misrepresenting license info as a med card.
 */
export function hasValidMedicalCert(
  status: string | null | undefined,
  expiration: string | null | undefined,
): boolean {
  if (isMeaningfulMedCertStatus(status)) return true
  // Some state DMVs return only the expiration and leave status blank. Accept
  // a bare expiration only if there's no conflicting bad status (we don't want
  // to "rescue" a bogus row that has status="VALID" + expiration=license-exp).
  if (status && status.trim()) return false
  return Boolean(expiration && expiration.trim())
}

/**
 * Extract medical certificate fields from Accio's plain-text report block.
 *
 * Accio structures each report as alternating section headers separated by
 * 100-underscore rules, e.g.:
 *
 *   ___________________________________________________________________
 *      MEDICAL CERTIFICATE INFORMATION
 *   ___________________________________________________________________
 *   Description: ...   Issue: 06/04/2024   Expiration: 06/02/2026
 *   Status:   CERTIFIED   Self Certificate: NON-EXCEPTED INTERSTATE.
 *   ___________________________________________________________________
 *      VIOLATIONS
 *   ...
 *
 * We MUST scope every regex to the text BETWEEN the medical header and the
 * next underscore rule. A previous version ran each regex against the full
 * text block — on Class D drivers (whose medical section says "NOT CERTIFIED"
 * with empty Issue/Expiration), the unscoped `Status:` regex grabbed the
 * LICENSE section's `Status: VALID` instead, falsely showing the driver as
 * having a valid med card.
 */
function extractMedicalInfoFromText(text: string): {
  issueDate?: string
  expiration?: string
  status?: string
  selfCertification?: string
} {
  const result: {
    issueDate?: string
    expiration?: string
    status?: string
    selfCertification?: string
  } = {}

  // 1. Find the medical block. Header line is "MEDICAL CERTIFICATE INFORMATION"
  //    (most states) or "CDL Medical Information" (NC), sandwiched between
  //    underscore rules. We grab everything up to the next rule of >=20
  //    underscores (real reports use 100 but we're tolerant).
  const blockMatch = text.match(
    /(?:MEDICAL CERTIFICATE INFORMATION|CDL MEDICAL INFORMATION)[^\n]*\n_{20,}\s*([\s\S]*?)(?:\n_{20,}|$)/i,
  )
  if (!blockMatch) return result
  const block = blockMatch[1]

  // 2. Issue: MM/DD/YYYY  (scoped — won't pick up "Issued: ..." from license)
  const issueMatch = block.match(/Issue:\s*(\d{1,2}\/\d{1,2}\/\d{4})/i)
  if (issueMatch) result.issueDate = issueMatch[1]

  // 3. Expiration: MM/DD/YYYY  (scoped — won't pick up "Expires: ..." from license)
  const expirationMatch = block.match(/Expiration:\s*(\d{1,2}\/\d{1,2}\/\d{4})/i)
  if (expirationMatch) result.expiration = expirationMatch[1]

  // 3b. NC tabular fallback — no "Issue:"/"Expiration:" labels, instead a
  //     column header row followed by a data row:
  //       Self Certificate Type     Issued      Effective   Expiration  Downgraded
  //       NON-EXCEPTED INTERSTATE   10/06/2025              10/06/2027
  //     Columns can be blank (Effective above), so we map each date in the data
  //     row to whichever header label its column position is closest to.
  if (!result.issueDate && !result.expiration) {
    const tableMatch = block.match(
      /^(Self Certificate Type[^\n]*)\n([^\n]*\d{1,2}\/\d{1,2}\/\d{4}[^\n]*)$/im,
    )
    if (tableMatch) {
      const headerLine = tableMatch[1]
      const dataLine = tableMatch[2]
      const columns: Array<[keyof typeof result | 'effective', number]> = [
        ['issueDate', headerLine.search(/\bIssued\b/i)],
        ['effective', headerLine.search(/\bEffective\b/i)],
        ['expiration', headerLine.search(/\bExpiration\b/i)],
      ]
      const dateRe = /\d{1,2}\/\d{1,2}\/\d{4}/g
      let dm: RegExpExecArray | null
      let firstDateIdx = -1
      while ((dm = dateRe.exec(dataLine)) !== null) {
        if (firstDateIdx < 0) firstDateIdx = dm.index
        // Nearest header column wins. Fixed-width-ish layout means the date's
        // start index sits at (or near) its column's header index.
        let best: typeof columns[number] | null = null
        let bestDist = Infinity
        for (const col of columns) {
          if (col[1] < 0) continue
          const dist = Math.abs(dm.index - col[1])
          if (dist < bestDist) {
            bestDist = dist
            best = col
          }
        }
        if (best && best[0] !== 'effective') {
          result[best[0]] = dm[0]
        }
      }
      // Self-cert type = data-row text left of the first date column.
      if (firstDateIdx > 0 && !result.selfCertification) {
        const v = dataLine.slice(0, firstDateIdx).trim()
        if (v) result.selfCertification = v
      }
    }
  }

  // 4. Status: ...  Capture multi-word values like "NOT CERTIFIED" by reading
  //    until either 2+ spaces (Accio's column separator) or end of line. Then
  //    drop "no med cert" sentinels so we don't render them as a real status.
  const statusMatch = block.match(/Status:\s+([^\n]*?)(?=\s{2,}\S|\s*$)/im)
  if (statusMatch) {
    const raw = statusMatch[1].trim()
    if (isMeaningfulMedCertStatus(raw)) {
      result.status = raw.toUpperCase()
    }
  }

  // 5. Self Certificate: ... (e.g. "NON-EXCEPTED INTERSTATE"). Empty value on
  //    Class D drivers — skip when blank.
  const selfCertMatch = block.match(/Self Certificate:\s*([^\n]*?)(?:\.|\n|$)/i)
  if (selfCertMatch) {
    const v = selfCertMatch[1].trim()
    if (v) result.selfCertification = v
  }

  return result
}

/**
 * Extract DMV-reported personal characteristics from Accio's plain-text block.
 *
 * The text block has a fixed two-line layout right under the address header:
 *
 *   Sex : MALE      Weight: 165        DOB: 01/05/1970            AGE: 56
 *   Eyes: BROWN     Height: 5' 08"     Hair: BROWN        Donor:
 *
 * Each "Label: VALUE" pair is separated by 2+ spaces from the next pair. We
 * grab each value up to either 2+ spaces (column boundary) or end-of-line.
 * All fields are best-effort — return undefined when missing rather than
 * fabricating empty strings (lets callers cleanly skip rendering).
 */
function extractPersonalCharacteristicsFromText(text: string): {
  sex?: string
  weight?: string
  height?: string
  eyes?: string
  hair?: string
  donor?: string
} {
  const result: {
    sex?: string
    weight?: string
    height?: string
    eyes?: string
    hair?: string
    donor?: string
  } = {}

  // Column layout contract: "Label: VALUE" with ONE space between label and
  // value, and 2+ spaces between columns. Two critical regex choices:
  //   - `[ \t]?` (at most one space) after the colon. A blank field (NC leaves
  //     Sex/Weight/Height/etc. empty) is followed by the column-separator run
  //     of spaces; with `[ \t]*` the regex ate that run and lazily captured the
  //     NEXT column's content ("Weight: DOB", "Height: Iss Date: 10/19/2022").
  //     With `[ \t]?` the lookahead sees the 2+ space separator immediately and
  //     the capture stays empty → field correctly skipped.
  //   - `[ \t]` only, never `\s`, so the regex can't cross newlines and grab
  //     the underscore separator row (the old Donor bug).
  const rules: Array<[keyof typeof result, RegExp]> = [
    ['sex', /\bSex[ \t]*:[ \t]?([^\n]*?)(?=[ \t]{2,}\S|[ \t]*$)/im],
    ['weight', /\bWeight[ \t]*:[ \t]?([^\n]*?)(?=[ \t]{2,}\S|[ \t]*$)/im],
    // Height includes a quote ("5' 08\"") so we deliberately allow inner quotes.
    ['height', /\bHeight[ \t]*:[ \t]?([^\n]*?)(?=[ \t]{2,}\S|[ \t]*$)/im],
    ['eyes', /\bEyes[ \t]*:[ \t]?([^\n]*?)(?=[ \t]{2,}\S|[ \t]*$)/im],
    ['hair', /\bHair[ \t]*:[ \t]?([^\n]*?)(?=[ \t]{2,}\S|[ \t]*$)/im],
    ['donor', /\bDonor[ \t]*:[ \t]?([^\n]*?)(?=[ \t]{2,}\S|[ \t]*$)/im],
  ]
  // Defense in depth: even if a capture slips through, never accept a value
  // that is (or starts with) one of the OTHER columns' labels on these lines.
  const neighborLabels = /^(?:Sex|Weight|Height|Eyes|Hair|Donor|DOB|AGE|Iss Date|Exp Date)\b/i
  for (const [key, regex] of rules) {
    const m = text.match(regex)
    if (m) {
      const v = m[1].trim()
      // Reject underscore separators and label-shaped values ("Weight:") that
      // indicate the capture landed on a neighboring column.
      if (v && !/^_+$/.test(v) && !/^[\w][\w\s]*:$/.test(v) && !neighborLabels.test(v)) {
        result[key] = v
      }
    }
  }
  return result
}

/**
 * Extract the "As of: M/D/YYYY h:mm:ss AM/PM" timestamp the DMV stamps on the
 * report. We keep the raw string (don't try to normalize timezones) because
 * the DMV doesn't tell us what zone it's in — we just display it verbatim.
 *
 * Bug guard: use `[ \t]*` (not `\s*`) after the colon so the regex can't cross
 * a newline and capture an underscore separator row on states where the "As of"
 * field is blank (e.g. MO DRIVER NOT FOUND reports). Also reject values that
 * contain no digit — real timestamps always have at least one digit.
 */
function extractAsOfDateFromText(text: string): string | undefined {
  const m = text.match(/^\s*As\s*of\s*:[ \t]*([^\n]+?)\s*$/im)
  if (!m) return undefined
  const v = m[1].trim()
  if (!v || /^_+$/.test(v) || !/\d/.test(v)) return undefined
  return v
}

/**
 * Extract the state's printed point total, e.g. NC's "TOTAL STATE POINTS = 0".
 * Returns undefined when the state doesn't print one (most don't).
 */
function extractTotalStatePointsFromText(text: string): number | undefined {
  const m = text.match(/TOTAL\s+(?:STATE\s+)?POINTS\s*[=:]\s*(\d+)/i)
  return m ? parseInt(m[1], 10) : undefined
}

/**
 * Some states emit a separate "CDL Status: VALID" line in the text block but
 * don't populate `<cdl_status>` in the structured `<mvr_license>`. This pulls
 * just that line so the License section can show CDL status alongside the
 * regular license status.
 */
function extractCdlStatusFromText(text: string): string | undefined {
  const m = text.match(/^\s*CDL\s+Status\s*:\s*([^\n]+?)\s*$/im)
  return m ? m[1].trim().toUpperCase() : undefined
}

/**
 * "Name:     HULME, DAVID P                    Report Clear:NO" → "HULME, DAVID P".
 * Anchored to line start so "Medical Examiner Name:" can't match; capture stops
 * at the 2+ space column gap before the next field.
 */
function extractDmvRecordNameFromText(text: string): string | undefined {
  const m = text.match(/^\s*Name\s*:[ \t]*([^\n]+?)(?=[ \t]{2,}\S|[ \t]*$)/im)
  const v = m?.[1]?.trim()
  return v && !/^_+$/.test(v) ? v : undefined
}

/** "Report Clear: NO" → false, "Report Clear: YES" → true, absent → undefined. */
function extractReportClearFromText(text: string): boolean | undefined {
  const m = text.match(/Report\s+Clear\s*:[ \t]*(YES|NO)\b/i)
  if (!m) return undefined
  return m[1].toUpperCase() === 'YES'
}

/**
 * Accio's NOTES section prints identity mismatches between what we ordered
 * and what the DMV holds:
 *
 *   **** MA-Mismatch Alerts: ****
 *   Order parameter Date of Birth (01-01-1987) did not match
 *   Order parameter Last name (SMITH) did not match
 *   ____________________________________
 *
 * Returns each alert line (trimmed) up to the next underscore rule.
 */
function extractMismatchAlertsFromText(text: string): string[] {
  const m = text.match(/\*{2,}[^\n]*Mismatch\s+Alerts[^\n]*\*{2,}[ \t]*\n([\s\S]*?)(?:\n_{20,}|$)/i)
  if (!m) return []
  return m[1]
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line && !/^_+$/.test(line))
}

/**
 * Accio normalizes state suspension/withdrawal tables into one fixed-column
 * layout (seen on MA, IL and others):
 *
 *   ACTIONS     ORD/DATE    EFF/DATE    CLR/DATE    END/DATE    CODE    AVD
 *   ____________________________________________________________________
 *   SUSPENSION              08/17/26    09/03/26                D56     DE15
 *               DESCRIPTION: FAILURE TO PAY FINES
 *
 * Columns are often blank, so tokens can't be split positionally by count —
 * instead each token is assigned to whichever header column starts closest to
 * the token's own index (same trick as the NC medical table). Rows are matched
 * back to structured suspensions by effective date, which is the date Accio
 * puts in `<violation_date>`.
 */
interface SuspensionActionRow {
  effDate?: string
  clrDate?: string
  endDate?: string
  code?: string
  avd?: string
}

const SUSPENSION_TABLE_HEADER_RE = /^(ACTIONS\s+ORD\/DATE\s+EFF\/DATE\s+CLR\/DATE\s+END\/DATE\s+CODE\s+AVD)[ \t]*$/im

function extractSuspensionActionRowsFromText(text: string): SuspensionActionRow[] {
  const headerMatch = SUSPENSION_TABLE_HEADER_RE.exec(text)
  if (!headerMatch) return []
  const header = headerMatch[1]

  const columns: Array<[keyof SuspensionActionRow | 'ordDate' | 'action', number]> = [
    ['action', 0],
    ['ordDate', header.indexOf('ORD/DATE')],
    ['effDate', header.indexOf('EFF/DATE')],
    ['clrDate', header.indexOf('CLR/DATE')],
    ['endDate', header.indexOf('END/DATE')],
    ['code', header.indexOf('CODE')],
    ['avd', header.indexOf('AVD')],
  ]

  // Body = lines after the header up to the next rule, skipping the rule that
  // directly follows the header and the indented DESCRIPTION continuation lines.
  const afterHeader = text.slice(headerMatch.index + headerMatch[0].length)
  const rows: SuspensionActionRow[] = []
  let seenBody = false
  for (const line of afterHeader.split('\n')) {
    if (/^_{20,}\s*$/.test(line)) {
      if (seenBody) break
      continue
    }
    if (!line.trim()) continue
    if (/^\s+DESCRIPTION\s*:/i.test(line)) continue
    seenBody = true

    const row: SuspensionActionRow = {}
    const tokenRe = /\S+/g
    let t: RegExpExecArray | null
    while ((t = tokenRe.exec(line)) !== null) {
      let best: typeof columns[number] | null = null
      let bestDist = Infinity
      for (const col of columns) {
        const dist = Math.abs(t.index - col[1])
        if (dist < bestDist) {
          bestDist = dist
          best = col
        }
      }
      if (!best || best[0] === 'action' || best[0] === 'ordDate') continue
      if (t[0] === '-') continue // Accio's "no value" marker
      row[best[0]] = t[0]
    }
    if (row.effDate || row.clrDate || row.endDate) rows.push(row)
  }
  return rows
}

/** "08/17/26" or "08/17/2026" → "20260817" to match Accio's structured dates. */
function slashDateToYmd(value?: string): string | undefined {
  if (!value) return undefined
  const m = value.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2}|\d{4})$/)
  if (!m) return undefined
  const [, mm, dd, yy] = m
  // Two-digit years on driving records are either recent or decades old;
  // pivot at 70 so "26" → 2026 and "95" → 1995.
  const year = yy.length === 4 ? yy : Number(yy) < 70 ? `20${yy}` : `19${yy}`
  return `${year}${mm.padStart(2, '0')}${dd.padStart(2, '0')}`
}

function attachSuspensionActionsFromText(suspensions: Suspension[], text: string): Suspension[] {
  const rows = extractSuspensionActionRowsFromText(text)
  if (rows.length === 0) return suspensions

  // Consume rows as they're matched so two same-day actions each get their own.
  const unmatched = [...rows]
  return suspensions.map((s) => {
    const idx = unmatched.findIndex((r) => slashDateToYmd(r.effDate) === s.date)
    if (idx < 0) return s
    const [row] = unmatched.splice(idx, 1)
    return {
      ...s,
      clearedDate: slashDateToYmd(row.clrDate) ?? s.clearedDate,
      endDate: s.endDate ?? slashDateToYmd(row.endDate),
      acdCode: s.acdCode ?? row.code,
      avdCode: s.avdCode ?? row.avd,
    }
  })
}

/**
 * Text-block license fallback for states that don't emit `<mvr_license>` XML.
 *
 * Parses the LICENSE AND PERMIT INFORMATION section (the underscore-delimited
 * block common to most state formats) into MvrLicense entries. Only called
 * when `extractMvrLicenses` returns an empty array.
 *
 * VA format example:
 *   License: COMMERCIAL    Orig. Issued:     Issued: 10/07/2025    Expires: 07/02/2033
 *   Status: LICENSED
 *   Class: A - ANY COMBINATION OF VEHICLES...
 */
/**
 * Accio's New Jersey fill is a labeled summary, not the underscore DMV printout
 * and not `<mvr_license>` / `<mvr_violation>` tags. The header is the detector
 * so a normal state record that happens to contain "License Class:" is left alone.
 *
 * Only fills fields the structured parse left empty. "Not provided" and
 * "None reported" stay empty — they are not a class, a violation, or a date.
 */
function applyNarrativeMvrSummary(result: ParsedMvrResult, text: string): void {
  if (!/^NEW JERSEY MOTOR VEHICLE RECORD\s*$/m.test(text)) return

  const { header, sections } = splitNarrativeSections(text)
  const stateCode = result.licenseState && /^[A-Za-z]{2}$/.test(result.licenseState)
    ? result.licenseState.toUpperCase()
    : narrativeStateCode(labeled(header, ['License State']))

  if (!result.licenses || result.licenses.length === 0) {
    const license = narrativeLicense(header)
    if (license) {
      result.licenses = [license]
      if (!result.licenseExpirationDate && license.expirationDate) {
        result.licenseExpirationDate = license.expirationDate
      }
    }
  }

  if (!result.dmvRecordName) {
    const driverName = labeled(header, ['Driver Name'])
    if (driverName) result.dmvRecordName = driverName
  }

  if (!result.violations || result.violations.length === 0) {
    const violations = narrativeViolations(sections.get('VIOLATIONS') ?? '', stateCode)
    if (violations.length > 0) {
      result.violations = violations
      result.violationCount = violations.length
    }
  }

  if (!result.accidents || result.accidents.length === 0) {
    const accidents = narrativeAccidents(sections.get('ACCIDENTS') ?? '')
    if (accidents.length > 0) {
      result.accidents = accidents
      result.accidentCount = accidents.length
    }
  }

  if (!result.suspensions || result.suspensions.length === 0) {
    const suspensions = narrativeSuspensions(sections.get('SUSPENSIONS') ?? '', stateCode)
    if (suspensions.length > 0) {
      result.suspensions = suspensions
      result.suspensionCount = suspensions.length
    }
  }

  const medicalBody = sections.get('MEDICAL') ?? ''
  if (medicalBody) {
    if (!result.medicalCertStatus) result.medicalCertStatus = labeled(medicalBody, ['Status'])
    if (!result.medicalCertIssueDate) {
      result.medicalCertIssueDate = narrativeYmd(labeled(medicalBody, ['Issued']))
    }
    if (!result.medicalCertExpiration) {
      result.medicalCertExpiration = narrativeYmd(labeled(medicalBody, ['Expiration']))
    }
    if (!result.medicalCertSelfCertification) {
      result.medicalCertSelfCertification = labeled(medicalBody, ['Self-Certification Type'])
    }
    if (!result.medicalExaminer) {
      const examiner = narrativeExaminer(medicalBody)
      if (examiner) result.medicalExaminer = examiner
    }
  }

  if (!result.additionalDriverInfo || result.additionalDriverInfo.length === 0) {
    const notes = narrativeAdminNotes(sections.get('ADDITIONAL') ?? '')
    if (notes.length > 0) result.additionalDriverInfo = notes
  }
}

/** A summary value that means "the state did not send this." */
function narrativeBlank(value: string | undefined): boolean {
  if (!value) return true
  const cleaned = value.trim().replace(/\.+$/, '').trim().toLowerCase()
  return (
    cleaned === '' ||
    cleaned === 'n/a' ||
    cleaned === 'na' ||
    cleaned === 'none' ||
    cleaned === 'none reported' ||
    cleaned === 'no activity reported' ||
    // "Not provided." and "Not provided in license section." are the same gap.
    cleaned.startsWith('not provided')
  )
}

function labeled(block: string, labels: string[]): string | undefined {
  for (const label of labels) {
    const match = block.match(new RegExp(`^${label}:\\s*(.+)$`, 'im'))
    const value = match?.[1]?.trim()
    if (value && !narrativeBlank(value)) return value
  }
  return undefined
}

function narrativeYmd(value: string | undefined): string | undefined {
  if (!value || narrativeBlank(value)) return undefined
  return slashDateToYmd(value)
}

function narrativeStateCode(value: string | undefined): string | undefined {
  if (!value || narrativeBlank(value)) return undefined
  const trimmed = value.trim()
  if (/^[A-Za-z]{2}$/.test(trimmed)) return trimmed.toUpperCase()
  return trimmed.toLowerCase() === 'new jersey' ? 'NJ' : undefined
}

function splitNarrativeSections(text: string): { header: string; sections: Map<string, string> } {
  const sections = new Map<string, string[]>()
  const header: string[] = []
  let current: string | null = null
  for (const line of text.split('\n')) {
    const name = narrativeSectionName(line.trim())
    if (name) {
      current = name
      sections.set(name, [])
      continue
    }
    if (current) sections.get(current)!.push(line)
    else header.push(line)
  }
  const joined = new Map<string, string>()
  for (const [name, lines] of sections) joined.set(name, lines.join('\n'))
  return { header: header.join('\n'), sections: joined }
}

function narrativeSectionName(line: string): string | null {
  if (/^VIOLATIONS\b/i.test(line)) return 'VIOLATIONS'
  if (/^ACCIDENTS\b/i.test(line)) return 'ACCIDENTS'
  if (/^SUSPENSIONS\b/i.test(line)) return 'SUSPENSIONS'
  if (/^CDL MEDICAL CERTIFICATION$/i.test(line)) return 'MEDICAL'
  if (/^ADDITIONAL STATE INFORMATION$/i.test(line)) return 'ADDITIONAL'
  return null
}

function narrativeLicense(header: string): MvrLicense | null {
  const classRaw = labeled(header, ['License Class'])
  const typeRaw = labeled(header, ['License Type'])
  const status = labeled(header, ['License Status'])
  const endorsements = labeled(header, ['Endorsements'])
  const restrictions = labeled(header, ['License Restrictions', 'Restrictions'])
  const classParts = (classRaw ?? '').split(' - ')
  const classLetter = classParts[0]?.trim() || undefined
  const classDescription = classParts.slice(1).join(' - ').trim() || undefined
  const license: MvrLicense = {
    class: classLetter,
    classDescription,
    type: typeRaw ? typeRaw.toUpperCase() : undefined,
    status,
    expirationDate: narrativeYmd(labeled(header, ['Expiration Date'])),
    issueDate: narrativeYmd(labeled(header, ['Issue Date'])),
    endorsements,
    restrictions,
  }
  return license.class || license.status || license.type ? license : null
}

/** Events start with "10/10/2023 – description". Placeholder lines are not events. */
function narrativeEvents(body: string): Array<{ date: string; description: string; rest: string }> {
  const events: Array<{ date: string; description: string; rest: string }> = []
  let current: { date: string; description: string; lines: string[] } | null = null
  const flush = () => {
    if (!current) return
    events.push({ date: current.date, description: current.description, rest: current.lines.join('\n') })
  }
  for (const line of body.split('\n')) {
    const head = line.trim().match(/^(\d{1,2}\/\d{1,2}\/\d{2,4})\s*[–—-]\s*(.+)$/)
    if (head) {
      flush()
      current = { date: head[1], description: head[2].trim(), lines: [] }
    } else if (current) {
      current.lines.push(line)
    }
  }
  flush()
  return events
}

function narrativeCode(rest: string, label: string): string | undefined {
  const match = rest.match(new RegExp(`${label}:\\s*([A-Za-z0-9]+)`, 'i'))
  return match?.[1]
}

function narrativeViolations(body: string, stateCode: string | undefined): Violation[] {
  if (narrativeBlank(body.trim())) return []
  return narrativeEvents(body).map((event) => ({
    date: narrativeYmd(event.date),
    description: event.description,
    state: stateCode,
    acdCode: narrativeCode(event.rest, 'ACD'),
    stateCode: narrativeCode(event.rest, 'State Code'),
  }))
}

function narrativeAccidents(body: string): Accident[] {
  if (narrativeBlank(body.trim())) return []
  return narrativeEvents(body).map((event) => {
    const faultLine = labeled(event.rest, ['Fault'])
    // "Not specified" and "no determination of fault" are not a yes.
    const fault = faultLine && !/not specified|no determination|unknown/i.test(faultLine) ? faultLine : undefined
    return {
      date: narrativeYmd(event.date),
      description: event.description.replace(/\.$/, ''),
      fault,
    }
  })
}

function narrativeSuspensions(body: string, stateCode: string | undefined): Suspension[] {
  if (narrativeBlank(body.trim())) return []
  return narrativeEvents(body).map((event) => ({
    date: narrativeYmd(event.date),
    reason: event.description,
    state: stateCode,
    acdCode: narrativeCode(event.rest, 'ACD'),
  }))
}

function narrativeExaminer(body: string): ParsedMvrResult['medicalExaminer'] {
  const name = labeled(body, ['Medical Examiner'])
  const licenseLine = labeled(body, ['Examiner License'])
  const registry = labeled(body, ['National Registry Number'])
  if (!name && !licenseLine && !registry) return undefined
  const licenseParts = licenseLine?.split(/\s*[–—-]\s*/) ?? []
  const examiner: ParsedMvrResult['medicalExaminer'] = {}
  if (name) examiner.name = name
  if (licenseParts[0]) examiner.licenseNumber = licenseParts[0]
  if (licenseParts[1]) examiner.licenseJurisdiction = narrativeStateCode(licenseParts[1]) ?? licenseParts[1]
  if (registry) examiner.nationalRegistryNumber = registry
  return examiner
}

function narrativeAdminNotes(body: string): AdditionalDriverInfo[] {
  return narrativeEvents(body).map((event) => ({
    date: narrativeYmd(event.date),
    description: event.description.replace(/\.$/, ''),
    type: 'DRIVER OTHER INFORMATION',
  }))
}

function extractLicensesFromText(text: string): MvrLicense[] {
  // Scope to the LICENSE AND PERMIT INFORMATION block only.
  const blockMatch = text.match(
    /LICENSE AND PERMIT INFORMATION[^\n]*\n_{20,}\s*([\s\S]*?)(?:\n_{20,}|$)/i,
  )
  if (!blockMatch) return []

  const block = blockMatch[1]
  const typeLine = block.match(/^License:\s*([^\n]+)/im)
  if (!typeLine) return []

  // On some states "License:" is followed by the DL number (not the type).
  // If it looks alphanumeric-only (no spaces, mixed case) treat it as a number,
  // not a type description — and skip (the number is already on the order row).
  const rawType = typeLine[1].split(/\s{2,}/)[0]?.trim() ?? ''
  if (/^[A-Z0-9]{5,}$/.test(rawType)) return []

  // Dates may appear on the same line as "License: TYPE"
  const dateSource = typeLine[1]
  const origIssueMatch = dateSource.match(/Orig\.\s*Issued:\s*(\d[\d/]+)/i)
  const issuedMatch = dateSource.match(/(?<!Orig\.\s{0,5})Issued:\s*(\d[\d/]+)/i)
  const expiresMatch = dateSource.match(/Expires:\s*(\d[\d/]+)/i)

  const statusMatch = block.match(/^Status:\s*([^\n]+)/im)
  const classMatch = block.match(/^Class:\s*([^\n]+)/im)

  const classStr = classMatch?.[1]?.trim() ?? ''
  const parts = classStr.split(' - ')
  const classLetter = parts[0]?.trim() || undefined
  const classDescription = parts.slice(1).join(' - ').trim() || undefined

  const license: MvrLicense = {
    type: rawType || undefined,
    issueDate: issuedMatch?.[1] || undefined,
    originalIssueDate: origIssueMatch?.[1] || undefined,
    expirationDate: expiresMatch?.[1] || undefined,
    status: statusMatch?.[1]?.trim() || undefined,
    class: classLetter,
    classDescription,
  }

  return license.type || license.status || license.class ? [license] : []
}

/**
 * Extract endorsements from the ENDORSEMENTS text section as a fallback when
 * `<license_endorsements>` XML is empty.
 *
 * VA/typical format:
 *   ENDORSEMENTS
 *   ___
 *    Class: A  Lic. Type: COMMERCIAL
 *   |N TANK - N TANK|
 *
 * Each `|CODE DESC - CODE DESC|` line is one endorsement group.
 * Returns a comma-separated string matching the existing `endorsements` field type.
 */
function extractEndorsementsFromText(text: string): string | undefined {
  const blockMatch = text.match(/ENDORSEMENTS[^\n]*\n_{20,}\s*([\s\S]*?)(?:\n_{20,}|$)/i)
  if (!blockMatch) return undefined

  const block = blockMatch[1]
  const endorsements: string[] = []

  // Capture each pipe-delimited endorsement entry
  const entryRe = /\|([^|]+)\|/g
  let m: RegExpExecArray | null
  while ((m = entryRe.exec(block)) !== null) {
    // "N TANK - N TANK" → deduplicate and normalize to "N TANK"
    const parts = m[1]
      .split(/\s*-\s*/)
      .map((p) => p.trim())
      .filter(Boolean)
    const unique = [...new Set(parts)]
    endorsements.push(unique.join(', '))
  }

  return endorsements.length > 0 ? endorsements.join('; ') : undefined
}

/**
 * Extract medical examiner details from the MEDICAL EXAMINER INFORMATION text
 * section. This block appears on CDL driver records from states that include
 * examiner data (e.g. VA).
 *
 * VA format:
 *   Examiner full name: Seldat,Heather,,   MD License No: 0024180261   MD License jurisd: VIRGINIA
 *   MD Registry No: 6835767235
 */
function extractMedicalExaminerFromText(text: string): ParsedMvrResult['medicalExaminer'] {
  const blockMatch = text.match(
    /MEDICAL EXAMINER INFORMATION[^\n]*\n_{20,}\s*([\s\S]*?)(?:\n_{20,}|$)/i,
  )
  // NC embeds the examiner inside "CDL Medical Information" (no dedicated
  // section) with a different shape — handle that separately.
  if (!blockMatch) return extractNcMedicalExaminerFromText(text)

  const block = blockMatch[1]

  const nameMatch = block.match(/Examiner full name:\s*([^\n,]{2,}?)(?:\s{2,}|MD License|$)/im)
  const licNoMatch = block.match(/MD License No:\s*([^\s]+)/im)
  const licJurisdMatch = block.match(/MD License jurisd:\s*([^\n]+?)(?:\s{2,}|$)/im)
  const regNoMatch = block.match(/MD Registry No:\s*([^\s]+)/im)
  const phoneMatch = block.match(/Phone(?:\s+Number)?:\s*([^\n]+?)(?:\s{2,}|$)/im)

  // Clean up the name — Accio stores it as "Seldat,Heather,," (last,first,,suffix)
  let name: string | undefined
  if (nameMatch?.[1]) {
    const parts = nameMatch[1]
      .split(',')
      .map((p) => p.trim())
      .filter(Boolean)
    name = parts.length >= 2 ? `${parts[1]} ${parts[0]}` : parts[0]
  }

  const result: ParsedMvrResult['medicalExaminer'] = {}
  if (name) result.name = name
  if (licNoMatch?.[1]) result.licenseNumber = licNoMatch[1].trim()
  if (licJurisdMatch?.[1]) result.licenseJurisdiction = licJurisdMatch[1].trim()
  if (regNoMatch?.[1]) result.nationalRegistryNumber = regNoMatch[1].trim()
  if (phoneMatch?.[1]) result.phone = phoneMatch[1].trim()

  return Object.keys(result).length > 0 ? result : undefined
}

/**
 * NC-format medical examiner fallback. NC has no MEDICAL EXAMINER INFORMATION
 * section — examiner details sit inside "CDL Medical Information":
 *
 *   Medical Examiner Name: REBECCA G FISCHER
 *   Phone          License        State
 *   828-652-1400   0010-02229     NC
 *   Speciality: PHYSICIAN ASSISTANT            Registry Number: 7783787122
 */
function extractNcMedicalExaminerFromText(text: string): ParsedMvrResult['medicalExaminer'] {
  const nameMatch = text.match(/Medical Examiner Name:\s*([^\n]+?)\s*$/im)
  if (!nameMatch) return undefined

  const result: ParsedMvrResult['medicalExaminer'] = { name: nameMatch[1].trim() }

  // Phone/License/State are a header row followed by a data row.
  const phoneTable = text.match(/^Phone\s+License\s+State\s*\n([^\n]+)$/im)
  if (phoneTable) {
    const [phone, licenseNumber, state] = phoneTable[1].trim().split(/\s{2,}/)
    if (phone) result.phone = phone
    if (licenseNumber) result.licenseNumber = licenseNumber
    if (state) result.licenseJurisdiction = state
  }

  const regNoMatch = text.match(/Registry Number:\s*(\d+)/i)
  if (regNoMatch) result.nationalRegistryNumber = regNoMatch[1]

  return result
}

/**
 * Compute age in completed years from a YYYYMMDD birth-date string. We use
 * this instead of scraping "AGE: 56" from the text so the displayed age stays
 * accurate as time passes (an MVR pulled a year ago should show today's age,
 * not last year's).
 */
function computeAgeFromYmd(ymd?: string): number | undefined {
  if (!ymd || !/^\d{8}$/.test(ymd)) return undefined
  const year = Number(ymd.slice(0, 4))
  const month = Number(ymd.slice(4, 6))
  const day = Number(ymd.slice(6, 8))
  const today = new Date()
  let age = today.getUTCFullYear() - year
  const beforeBirthdayThisYear =
    today.getUTCMonth() + 1 < month ||
    (today.getUTCMonth() + 1 === month && today.getUTCDate() < day)
  if (beforeBirthdayThisYear) age -= 1
  return age >= 0 && age < 130 ? age : undefined
}

/**
 * Convert parsed result to JSONB format for database storage
 */
export function mvrResultToJsonb(result: ParsedMvrResult): Record<string, unknown> {
  // Get primary license from licenses array or fallback to basic license fields
  const primaryLicense = result.licenses && result.licenses.length > 0 
    ? result.licenses[0] 
    : null

  return {
    orderNumber: result.orderNumber,
    subOrderNumber: result.subOrderNumber,
    remoteOrderNumber: result.remoteOrderNumber,
    remoteSubOrderNumber: result.remoteSubOrderNumber,
    timeOrdered: result.timeOrdered,
    timeFilled: result.timeFilled,
    dmvAsOfDate: result.dmvAsOfDate,
    personalCharacteristics: result.personalCharacteristics,
    subject: result.subject ? {
      // Only store non-sensitive fields (exclude SSN)
      firstName: result.subject.firstName,
      middleName: result.subject.middleName,
      lastName: result.subject.lastName,
      nameSuffix: result.subject.nameSuffix,
      dateOfBirth: result.subject.dateOfBirth,
      email: result.subject.email,
      phone: result.subject.phone,
      address: result.subject.address,
      city: result.subject.city,
      state: result.subject.state,
      zip: result.subject.zip,
      country: result.subject.country,
      gender: result.subject.gender
    } : undefined,
    license: {
      number: result.licenseNumber,
      state: result.licenseState,
      expirationDate: result.licenseExpirationDate,
      // From mvr_license blocks
      class: primaryLicense?.class,
      code: primaryLicense?.code,
      type: primaryLicense?.type,
      status: primaryLicense?.status,
      issueDate: primaryLicense?.issueDate,
      endorsements: primaryLicense?.endorsements,
      restrictions: primaryLicense?.restrictions
    },
    licenses: result.licenses || [], // All license blocks
    violations: {
      totalPoints: result.totalPoints || 0,
      totalPointsSource: result.totalPointsSource,
      count: result.violationCount || 0,
      details: result.violations || []
    },
    accidents: {
      count: result.accidentCount || 0,
      details: result.accidents || []
    },
    suspensions: {
      count: result.suspensionCount || 0,
      details: result.suspensions || []
    },
    additionalDriverInfo: result.additionalDriverInfo || [],
    // `dmvRecordText` is deliberately NOT stored here — it already lives in
    // `mvr_orders.result_xml`, and every renderer re-parses that on demand.
    mismatchAlerts: result.mismatchAlerts || [],
    reportClear: result.reportClear,
    dmvRecordName: result.dmvRecordName,
    medical: {
      certExpiration: result.medicalCertExpiration,
      certIssueDate: result.medicalCertIssueDate,
      certStatus: result.medicalCertStatus,
      selfCertification: result.medicalCertSelfCertification
    },
    medicalExaminer: result.medicalExaminer,
    fees: result.fees,
    status: {
      filledStatus: result.filledStatus,
      filledCode: result.filledCode,
      heldForReview: result.heldForReview,
      heldForReleaseForm: result.heldForReleaseForm
    }
  }
}

