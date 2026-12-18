import { getBlockDefinition } from '@/lib/block-registry'
import { parseApplicationType } from '@/lib/driver-application-type'
import { SITE_RESUME_ROLES } from '@/lib/resume-source-role'
import {
  getCdlData,
  getLicenseScan,
  getDevPortfolio,
  getDevGithub,
  getDriverDocuments,
  saveDevGithub,
} from '@/lib/block-data'
import {
  computeDotVerifiedCoverage,
  summarizeDotVerifiedCoverage,
} from '@/lib/dot-verified-coverage'
import type {
  Form1WithProvenance,
  Form2WithProvenance,
} from '@/lib/dot-field-provenance'
import { omitScreeningHistoryFromForm2 } from '@/lib/dot-field-provenance'
import type {
  ProjectedCareerCard,
  CareerCardSection,
  SectionBlockType,
  ResumeData,
  DotAppData,
  MvrData,
  PspData,
  CdlData,
  PortfolioData,
  GitHubData,
  ProjectsData,
  ScreeningConsentData,
  LicenseScanCardData,
  DriverDocumentCardFile,
  OnChainCredential,
} from '@/types/career-card'
import { loadCardAttestedFacts } from '@/lib/card-attested-facts'
import { syncConfirmedLicenseName } from '@/lib/apply-license-scan'

/** @deprecated Empty resume heroes are no longer shown — resume appears only with a real artifact. */
export const EMPTY_STORM_RESUME_CARD: ResumeData = {
  id: '__storm_resume_placeholder__',
  title: '',
  filename: '',
  ipfsHash: '',
  verificationStatus: 'EMPTY',
  structuredData: null,
  createdAt: new Date(0).toISOString(),
}

const EMPTY_DOT_APP_CARD: DotAppData = {
  id: '',
  status: 'empty',
  isComplete: false,
  createdAt: '',
}

/**
 * Fallback data for installed blocks that have no user data yet.
 * Without this, blocks the user just added would silently disappear from the
 * career card because `fetchSectionData` returns null → the section loop
 * skips them. The empty placeholder ensures the block still renders
 * (particularly in Construct with a "Set up" button).
 *
 * Resume types intentionally omit empty fallbacks — no empty resume hero.
 */
const EMPTY_SECTION_DATA: Record<string, unknown> = {
  'driver-dot-application': EMPTY_DOT_APP_CARD,
  'driver-mvr': {
    orderId: '',
    orderStatus: 'none',
    licenseState: '',
    orderedAt: '',
    completedAt: null,
    results: null,
    employerPaidScreening: false,
  } satisfies MvrData,
  'driver-psp': {
    orderId: '',
    orderStatus: 'none',
    licenseState: '',
    orderedAt: '',
    completedAt: null,
    resultSummary: null,
    employerPaidScreening: false,
  } satisfies PspData,
  'driver-cdl-credentials': { cdlNumber: null, cdlState: null, cdlClass: null, cdlExpiration: null, endorsements: [], restrictions: [] } satisfies CdlData,
  'developer-portfolio': { portfolioUrl: null } satisfies PortfolioData,
  'developer-github': { username: null, avatarUrl: null, bio: null, publicRepos: 0, followers: 0, languages: {}, topRepos: [] } satisfies GitHubData,
  'developer-projects': { projects: [] } satisfies ProjectsData,
  'driver-screening-consent': { bundles: [] } satisfies ScreeningConsentData,
}

function computeCareerCardSignals(
  sections: CareerCardSection[],
  employerConfirmedEmploymentCount: number,
): {
  onChainCredentialCount: number
  careerCardScore: number
  onChainCredentials: OnChainCredential[]
} {
  // DEC-2026-05-014 / 07-001: self-reported resumes/DOT never count as on-chain credentials.
  // Issuer-backed Midnight facts surface via attestation panels, not Base tx hashes.
  const onChainCredentials: OnChainCredential[] = []
  const onChain = 0
  const sectionScore = Math.min(sections.length * 12, 60)
  const employerBonus = Math.min(employerConfirmedEmploymentCount * 10, 20)
  const chainBonus = 0
  return {
    onChainCredentialCount: onChain,
    careerCardScore: Math.min(100, sectionScore + employerBonus + chainBonus),
    onChainCredentials,
  }
}
import type { SupabaseClient } from '@supabase/supabase-js'
import { resolveResumeDocumentSignedUrl } from '@/lib/document-storage'
import { applyLensOrderAndFilterPerPage, getLensOrDefault } from '@/lib/career-card-lenses'
import { ensureHubBlocksForEmployerInitiatedActions } from '@/lib/ensure-hub-blocks-psp-mvr-bundle'
import { readCardPage } from '@/lib/hub-block-config'
import {
  pickPendingEmployerScreening,
  type CandidateRequestScreeningRow,
  type PickedPendingEmployerScreening,
} from '@/lib/pending-employer-screening'

export type ProjectedCareerCardContactMode = 'self' | 'public' | 'employer'

export interface BuildProjectedCareerCardInput {
  memberSince: string
  shareToken: string | null
  shareSettings: { showContact: boolean; allowConnect: boolean }
  contactMode: ProjectedCareerCardContactMode
  /** Public share page only — shown on the card header */
  viewCount?: number
  /**
   * Optional lens to project through. Self + public views resolve this to the
   * user's default "Full profile" when omitted. Employer view ignores lenses
   * entirely so recruiters see the neutral projection, not a candidate-framed
   * subset.
   */
  lensId?: string | null
  /**
   * Agency hub only. Puts the license number on the career card.
   * Ignored for the driver's own card and for a public share link.
   */
  releaseIdentifiers?: boolean
  /**
   * Employer card only. True after an application, a used invite, or an
   * accepted request. A public link and a talent-search stranger stay off.
   */
  includeSharedDocuments?: boolean
}

const DRIVER_CARD_LEAD = [
  'storm-resume',
  'driver-resume',
  'developer-resume',
  'general-resume',
  'driver-license',
  'driver-dot-application',
] as const

/** Keep resume and the license scan ahead of everything else on the driver's card. */
function pinDriverLeadSections(
  visible: CareerCardSection[],
  source: CareerCardSection[],
): CareerCardSection[] {
  const lead: CareerCardSection[] = []
  for (const id of DRIVER_CARD_LEAD) {
    const section = source.find((s) => s.blockType === id)
    if (section) lead.push(section)
  }
  const leadIds = new Set(lead.map((s) => s.blockType))
  return [...lead, ...visible.filter((s) => !leadIds.has(s.blockType))]
}

/**
 * Single builder for the hub-projected career card (installed blocks × registry).
 * Used by GET /api/career-card and GET /api/employer/talent/[userId].
 */
export async function buildProjectedCareerCard(
  supabase: SupabaseClient,
  userId: string,
  meta: BuildProjectedCareerCardInput,
): Promise<ProjectedCareerCard> {
  const [userProfile, onboarding] = await Promise.all([
    supabase
      .from('user_profiles')
      .select('first_name, last_name, display_name, avatar_url, headline, email, phone, city, state, professional_summary')
      .eq('user_id', userId)
      .maybeSingle()
      .then((r) => r.data),
    supabase
      .from('hub_onboarding')
      .select('occupation')
      .eq('user_id', userId)
      .maybeSingle()
      .then((r) => r.data),
  ])

  const upName =
    [userProfile?.first_name, userProfile?.last_name].filter(Boolean).join(' ').trim() ||
    userProfile?.display_name?.trim() ||
    ''
  // A confirmed license read replaces a name the driver typed. The card
  // shows that name, including the middle name, and the profile row is
  // brought back in line if a later save put the typed name back.
  const licenseName = await syncConfirmedLicenseName(supabase, userId)
  const userName = licenseName || upName || 'Candidate'
  const avatarUrl = userProfile?.avatar_url ?? null

  const location =
    userProfile?.city && userProfile?.state
      ? `${userProfile.city}, ${userProfile.state}`
      : null

  const profileSummary = userProfile?.professional_summary ?? null

  // Resolve the lens up-front so section filtering can happen in one place
  // downstream. Employer view bypasses lens framing (see note on BuildProjectedCareerCardInput).
  const lensRow =
    meta.contactMode === 'employer'
      ? null
      : await getLensOrDefault(supabase, userId, meta.lensId ?? null)

  const summary =
    lensRow?.custom_summary && lensRow.custom_summary.trim().length > 0
      ? lensRow.custom_summary
      : profileSummary

  const includeContact =
    meta.contactMode === 'self' ||
    meta.contactMode === 'employer' ||
    (meta.contactMode === 'public' && meta.shareSettings.showContact)

  const contact = includeContact
    ? {
        email: userProfile?.email ?? null,
        phone: userProfile?.phone ?? null,
      }
    : undefined

  // Career card reads hub_blocks directly (not /api/hub/blocks). Heal missing
  // tiles here for self-view so employer orders appear without a separate hub refresh.
  if (meta.contactMode === 'self') {
    await ensureHubBlocksForEmployerInitiatedActions(supabase, userId)
  }

  const { data: hubBlocks } = await supabase
    .from('hub_blocks')
    .select('id, block_type, config')
    .eq('user_id', userId)
    .order('position', { ascending: true })

  type HubRow = { id: string; block_type: string; config: Record<string, unknown> | null }
  const hubRows = (hubBlocks ?? []) as HubRow[]
  const installedTypes = hubRows.map((b) => b.block_type)
  const hasStormResume = installedTypes.includes('storm-resume')
  const legacyResumeBlockTypes = new Set(['driver-resume', 'developer-resume', 'general-resume'])
  const resumeBlockTypes = new Set([
    'storm-resume',
    'driver-resume',
    'developer-resume',
    'general-resume',
  ])

  let pickedPendingScreening: PickedPendingEmployerScreening | null = null
  if (meta.contactMode === 'self') {
    const { data: pendingReqRows } = await supabase
      .from('candidate_requests')
      .select(
        `
        id,
        request_type,
        target_block_type,
        status,
        created_at,
        company:companies(company_name)
      `,
      )
      .eq('candidate_user_id', userId)
      .in('status', ['pending', 'viewed'])
      .order('created_at', { ascending: false })
      .limit(40)
    pickedPendingScreening = pickPendingEmployerScreening(
      (pendingReqRows ?? []) as unknown as CandidateRequestScreeningRow[],
    )
  }

  // Track B strict visibility (docs/EV_CONSENT_STACK.md): the projection
  // never itemizes EV confirmations. We only count verified, non-hidden
  // packets — enough for the score and a neutral "available on request" line.
  // EV material itself reaches an employer solely through a Step 6 grant.
  const [evrResult, attestedFacts] = await Promise.all([
    supabase
      .from('employment_verification_requests')
      .select('id', { count: 'exact', head: true })
      .eq('driver_id', userId)
      .in('status', ['VERIFIED', 'PARTIALLY_VERIFIED'])
      .eq('driver_hidden', false),
    loadCardAttestedFacts(supabase, userId),
  ])

  if (evrResult.error) {
    console.warn('[CAREER CARD] EV count skipped (apply migration 108):', evrResult.error.message)
  }
  const employerConfirmed = evrResult.error ? 0 : (evrResult.count ?? 0)

  // EV facts are driver-owned until a Step 6 grant. Public share links and the
  // employer talent card must not advertise "previous employer verified" — that
  // is itemized EV content, not a public badge. The card keeps the neutral
  // "available on request" line from employerConfirmed.
  const cardFacts =
    meta.contactMode === 'self'
      ? attestedFacts
      : attestedFacts.filter((fact) => fact.factType !== 'previous_employer_verified')

  const sections: CareerCardSection[] = []

  // Employer and public cards still lead with DOT. The driver's own card
  // leads with resume + license, because those two fill the DOT application.
  // MVR and PSP stay off that card — they live in the File.
  const hasDotApp = installedTypes.includes('driver-dot-application')
  const isDriverSelf = meta.contactMode === 'self' && installedTypes.some((t) => t.startsWith('driver-'))

  for (const row of hubRows) {
    const blockType = row.block_type
    if (hasStormResume && legacyResumeBlockTypes.has(blockType)) continue
    if (!isDriverSelf && hasDotApp && resumeBlockTypes.has(blockType)) continue
    if (isDriverSelf && (blockType === 'driver-mvr' || blockType === 'driver-psp')) continue
    const def = getBlockDefinition(blockType)
    if (!def) continue
    // storm-resume is hidden on employer cards. The driver's card still shows it,
    // because the upload is what fills the DOT application.
    const forceResumeOnDriverCard = isDriverSelf && resumeBlockTypes.has(blockType)
    if (!def.appearsOnCareerCard && !forceResumeOnDriverCard) continue

    const fetched = await fetchSectionData(
      supabase,
      userId,
      blockType as SectionBlockType,
      avatarUrl,
      meta.contactMode,
      meta.contactMode === 'employer' && meta.releaseIdentifiers === true,
    )
    let sectionData: CareerCardSection['data']
    let needsSetup = false
    if (fetched) {
      sectionData = fetched
    } else {
      // The driver's card always offers an upload, even before a file exists.
      // Employer and public cards still hide an empty resume.
      if (resumeBlockTypes.has(blockType)) {
        if (!isDriverSelf) continue
        sectionData = EMPTY_STORM_RESUME_CARD
        needsSetup = true
      } else {
        const fallback = EMPTY_SECTION_DATA[blockType]
        if (!fallback) continue
        sectionData = fallback as CareerCardSection['data']
        needsSetup = true
      }
    }

    let cardPage = readCardPage(row.config ?? undefined)
    // DOT is the locked first section on page 1
    if (blockType === 'driver-dot-application') {
      cardPage = 1
    }

    sections.push({
      blockType: blockType as SectionBlockType,
      label: def.label,
      icon: def.icon,
      data: sectionData,
      hubBlockId: row.id,
      cardPage,
      needsSetup,
    })
  }

  // My Files + journey: screening consent is `appearsOnCareerCard: false` in the registry
  // (employers do not see this strip on the shared card), but self Construct still needs
  // a section so the vault row + hub document picker can attach to this block.
  const screeningConsentHubRow = hubRows.find((r) => r.block_type === 'driver-screening-consent')
  if (screeningConsentHubRow && meta.contactMode === 'self') {
    const consentData =
      (await fetchScreeningConsentSectionData(supabase, userId)) ??
      (EMPTY_SECTION_DATA['driver-screening-consent'] as ScreeningConsentData)
    if (!sections.some((s) => s.blockType === 'driver-screening-consent')) {
      sections.push({
        blockType: 'driver-screening-consent',
        label: getBlockDefinition('driver-screening-consent')?.label ?? 'Screening consent',
        icon: 'ShieldCheck',
        data: consentData,
        hubBlockId: screeningConsentHubRow.id,
        cardPage: readCardPage(screeningConsentHubRow.config ?? undefined),
        needsSetup: consentData.bundles.length === 0,
      })
    }
  }

  if (isDriverSelf) {
    if (!sections.some((s) => resumeBlockTypes.has(s.blockType))) {
      const resumeRow = hubRows.find((r) => r.block_type === 'storm-resume')
      sections.push({
        blockType: 'storm-resume',
        label: 'Provven Resume',
        icon: 'FileText',
        data: EMPTY_STORM_RESUME_CARD,
        hubBlockId: resumeRow?.id,
        cardPage: 1,
        needsSetup: true,
      })
    }
    if (!sections.some((s) => s.blockType === 'driver-license')) {
      const scan = await getLicenseScan(supabase, userId)
      const licenseRow = hubRows.find((r) => r.block_type === 'driver-license')
      const confirmed = Boolean(scan?.confirmed_at)
      sections.push({
        blockType: 'driver-license',
        label: 'Driver license',
        icon: 'IdCard',
        data: {
          confirmed,
          barcodeRead: scan?.barcode_status === 'read',
        } satisfies LicenseScanCardData,
        hubBlockId: licenseRow?.id,
        cardPage: 1,
        needsSetup: !confirmed,
      })
    }

    // Resume and the license scan fill the DOT app, so they sit above it.
    const lead: CareerCardSection[] = []
    for (const id of DRIVER_CARD_LEAD) {
      const idx = sections.findIndex((s) => s.blockType === id)
      if (idx >= 0) lead.push(sections.splice(idx, 1)[0])
    }
    sections.unshift(...lead)
  } else {
    const dotIdx = sections.findIndex((s) => s.blockType === 'driver-dot-application')
    if (dotIdx > 0) {
      const [dot] = sections.splice(dotIdx, 1)
      sections.unshift(dot)
    }
  }

  // Apply the lens ordering + filter before computing signals so score reflects
  // what's actually visible on the card. Employer view uses the raw sections.
  // Per-page lens so `cardPage` boundaries stay stable under emphasis reorder.
  const projectedSections = lensRow
    ? applyLensOrderAndFilterPerPage(sections, lensRow)
    : sections

  // A lens can hide or reorder blocks. On the driver's card, resume and the
  // license scan stay first anyway — they are how the DOT application gets filled.
  const visibleSections = isDriverSelf
    ? pinDriverLeadSections(projectedSections, sections)
    : projectedSections

  if (pickedPendingScreening && meta.contactMode === 'self') {
    for (const s of projectedSections) {
      if (pickedPendingScreening.mode === 'screening_consent') {
        const base = { requestId: pickedPendingScreening.requestId, companyName: pickedPendingScreening.companyName }
        if (s.blockType === 'driver-psp') {
          s.data = { ...(s.data as PspData), pendingEmployerRequest: base }
        }
        if (s.blockType === 'driver-mvr') {
          s.data = { ...(s.data as MvrData), pendingEmployerRequest: base }
        }
      }
    }
  }

  const signals = computeCareerCardSignals(visibleSections, employerConfirmed)

  // Documents sit on the driver's own card as an upload area. An employer
  // sees the files only after a relationship exists. A public share link
  // never receives them — the lens filter above cannot add them either,
  // because this runs after it. The score above does not count this section,
  // so an empty upload area does not raise it.
  const shareDocuments =
    isDriverSelf ||
    (meta.contactMode === 'employer' && meta.includeSharedDocuments === true)
  if (shareDocuments) {
    const files = await loadDriverDocumentCardFiles(supabase, userId)
    if (meta.contactMode === 'self' || files.length > 0) {
      for (let i = visibleSections.length - 1; i >= 0; i -= 1) {
        if (visibleSections[i].blockType === 'driver-documents') visibleSections.splice(i, 1)
      }
      const hubRow = hubRows.find((row) => row.block_type === 'driver-documents')
      const def = getBlockDefinition('driver-documents')
      visibleSections.push({
        blockType: 'driver-documents',
        label: def?.label ?? 'Documents',
        icon: def?.icon ?? 'Files',
        data: { files },
        hubBlockId: hubRow?.id,
        cardPage: hubRow ? readCardPage(hubRow.config ?? undefined) : 1,
        needsSetup: files.length === 0,
      })
    }
  }

  return {
    userId,
    name: userName,
    avatarUrl,
    occupation: userProfile?.headline ?? onboarding?.occupation ?? null,
    professionalSummary: summary,
    location,
    memberSince: meta.memberSince,
    shareToken: meta.shareToken,
    sections: visibleSections,
    settings: meta.shareSettings,
    contact,
    viewCount: meta.contactMode === 'public' ? meta.viewCount : undefined,
    employerConfirmedEmploymentCount: employerConfirmed,
    employmentVerificationAvailable: employerConfirmed > 0,
    onChainCredentialCount: signals.onChainCredentialCount,
    onChainCredentials: signals.onChainCredentials,
    careerCardScore: signals.careerCardScore,
    attestedFacts: cardFacts,
    activeLens: lensRow
      ? { id: lensRow.id, name: lensRow.name, isDefault: lensRow.is_default }
      : undefined,
  }
}

async function loadDriverDocumentCardFiles(
  supabase: SupabaseClient,
  userId: string,
): Promise<DriverDocumentCardFile[]> {
  try {
    const documents = await getDriverDocuments(supabase, userId)
    return documents.map((doc) => ({
      id: doc.id,
      filename: doc.filename,
      uploadedAt: doc.uploadedAt,
    }))
  } catch (error) {
    console.warn('[CAREER CARD] documents skipped:', error)
    return []
  }
}

async function fetchSectionData(
  supabase: SupabaseClient,
  userId: string,
  blockType: SectionBlockType,
  userAvatarUrl: string | null,
  contactMode: ProjectedCareerCardContactMode,
  releaseIdentifiers = false,
): Promise<
  | ResumeData
  | DotAppData
  | MvrData
  | PspData
  | CdlData
  | PortfolioData
  | GitHubData
  | ProjectsData
  | ScreeningConsentData
  | null
> {
  switch (blockType) {
    case 'storm-resume':
      return fetchLatestResumeForUser(supabase, userId)
    case 'driver-resume':
    case 'developer-resume':
    case 'general-resume':
      return fetchResumeData(supabase, userId, blockType)
    case 'driver-dot-application':
      return fetchDotAppData(supabase, userId)
    case 'driver-screening-consent':
      return fetchScreeningConsentSectionData(supabase, userId)
    case 'driver-mvr':
      return fetchMvrData(supabase, userId, contactMode)
    case 'driver-psp':
      return fetchPspData(supabase, userId, contactMode)
    case 'driver-cdl-credentials':
      return fetchCdlData(supabase, userId, contactMode, releaseIdentifiers)
    case 'developer-portfolio':
      return fetchPortfolioData(supabase, userId)
    case 'developer-github':
      return fetchGitHubData(supabase, userId, userAvatarUrl)
    case 'developer-projects':
      return fetchProjectsData(supabase, userId)
    default:
      return null
  }
}

async function fetchScreeningConsentSectionData(
  supabase: SupabaseClient,
  userId: string,
): Promise<ScreeningConsentData | null> {
  const { data, error } = await supabase
    .from('screening_consent_bundles')
    .select(
      `
      id,
      status,
      completed_at,
      company:companies(company_name)
    `,
    )
    .eq('driver_user_id', userId)
    .order('completed_at', { ascending: false, nullsFirst: false })
    .limit(15)

  if (error) {
    console.warn('[projected-career-card] screening consent bundles:', error.message)
    return null
  }

  const bundles = (data ?? []).map((row: Record<string, unknown>) => {
    const c = row.company as { company_name?: string | null } | { company_name?: string | null }[] | null | undefined
    const obj = Array.isArray(c) ? c[0] : c
    return {
      id: String(row.id),
      companyName: obj?.company_name?.trim() || null,
      status: String(row.status ?? 'pending'),
      completedAt: (row.completed_at as string | null) ?? null,
    }
  })

  return { bundles }
}

/** Latest resume the site is allowed to show. A portfolio print is stored and skipped. */
async function fetchLatestResumeForUser(
  supabase: SupabaseClient,
  userId: string,
): Promise<ResumeData | null> {
  const { data } = await supabase
    .from('resumes')
    .select('id, title, filename, ipfs_hash, storage_path, verification_status, blockchain_tx_hash, structured_data, created_at')
    .eq('user_id', userId)
    .in('source_role', [...SITE_RESUME_ROLES])
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle()

  if (!data) return null
  return {
    id: data.id,
    title: data.title,
    filename: data.filename,
    ipfsHash: data.ipfs_hash,
    storagePath: data.storage_path ?? null,
    documentUrl: await resolveResumeDocumentSignedUrl(data),
    verificationStatus: data.verification_status,
    blockchainTxHash: data.blockchain_tx_hash,
    structuredData: data.structured_data,
    createdAt: data.created_at,
  }
}

async function fetchResumeData(
  supabase: SupabaseClient,
  userId: string,
  blockType: 'driver-resume' | 'developer-resume' | 'general-resume',
): Promise<ResumeData | null> {
  const sourceRole =
    blockType === 'developer-resume' ? 'developer' : blockType === 'general-resume' ? 'general' : 'driver'
  const { data } = await supabase
    .from('resumes')
    .select('id, title, filename, ipfs_hash, storage_path, verification_status, blockchain_tx_hash, structured_data, created_at')
    .eq('user_id', userId)
    .eq('source_role', sourceRole)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle()

  if (!data) return null
  return {
    id: data.id,
    title: data.title,
    filename: data.filename,
    ipfsHash: data.ipfs_hash,
    storagePath: data.storage_path ?? null,
    documentUrl: await resolveResumeDocumentSignedUrl(data),
    verificationStatus: data.verification_status,
    blockchainTxHash: data.blockchain_tx_hash,
    structuredData: data.structured_data,
    createdAt: data.created_at,
  }
}

async function fetchDotAppData(supabase: SupabaseClient, userId: string): Promise<DotAppData | null> {
  const { data } = await supabase
    .from('driver_applications')
    .select(
      'id, application_type, verification_status, is_complete, created_at, updated_at, blockchain_tx_hash, application_data',
    )
    .eq('user_id', userId)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle()

  if (!data) return null

  const appData = (data.application_data ?? {}) as {
    form1?: Form1WithProvenance
    form2?: Form2WithProvenance
    form3?: Record<string, unknown>
  }
  const form2 = omitScreeningHistoryFromForm2(appData.form2)
  const coverage = summarizeDotVerifiedCoverage(
    computeDotVerifiedCoverage(appData.form1, form2, appData.form3),
  )

  return {
    id: data.id,
    status: data.verification_status,
    isComplete: data.is_complete,
    applicationType: parseApplicationType(data.application_type),
    createdAt: data.created_at,
    updatedAt: data.updated_at,
    blockchainTxHash: data.blockchain_tx_hash,
    verifiedPercent: coverage.percent,
    verifiedCount: coverage.verifiedCount,
    verifiedTotalCount: coverage.totalCount,
    majorityVerified: coverage.majorityVerified,
  }
}

async function fetchPspData(
  supabase: SupabaseClient,
  userId: string,
  contactMode: ProjectedCareerCardContactMode,
): Promise<PspData | null> {
  // Self hub: candidate sees all orders (employer-paid + driver-owned).
  // Public share + employer talent card: driver-owned screening is NOT auto-published —
  // disclosure-controlled (P3.4-C). Consenting employers get driver-owned via talent API.
  if (contactMode === 'public' || contactMode === 'employer') {
    return null
  }

  let ordersQuery = supabase
    .from('psp_orders')
    .select('id, status, result_outcome, dl_state, created_at, completed_at, ordered_by_company_id')
    .eq('driver_user_id', userId)
  const { data: orders } = await ordersQuery.order('created_at', { ascending: false }).limit(8)

  if (!orders?.length) return null

  const ids = orders.map((o) => o.id)
  const { data: resultRows } = await supabase
    .from('psp_results')
    .select('psp_order_id, result_status')
    .in('psp_order_id', ids)

  const resultByOrderId = new Map((resultRows ?? []).map((r) => [r.psp_order_id as string, r]))

  const terminal = (s: string) => s === 'completed' || s === 'needs_review'
  const order =
    orders.find((o) => terminal(o.status) && resultByOrderId.has(o.id)) ?? orders[0]

  const row = resultByOrderId.get(order.id)
  const employerPaidScreening =
    contactMode === 'self' && Boolean((order as { ordered_by_company_id?: string | null }).ordered_by_company_id)
  return {
    orderId: order.id,
    orderStatus: order.status,
    resultOutcome: (order as { result_outcome?: PspData['resultOutcome'] }).result_outcome ?? null,
    licenseState: order.dl_state,
    orderedAt: order.created_at,
    completedAt: order.completed_at,
    resultSummary: row ? { resultStatus: row.result_status } : null,
    employerPaidScreening,
  }
}

async function fetchMvrData(
  supabase: SupabaseClient,
  userId: string,
  contactMode: ProjectedCareerCardContactMode,
): Promise<MvrData | null> {
  // Same disclosure gate as fetchPspData — see P3.4-C.
  if (contactMode === 'public' || contactMode === 'employer') {
    return null
  }

  let ordersQuery = supabase
    .from('mvr_orders')
    .select('id, status, result_outcome, dl_state, created_at, completed_at, ordered_by_company_id')
    .eq('driver_user_id', userId)
  const { data: orders } = await ordersQuery.order('created_at', { ascending: false }).limit(8)

  if (!orders?.length) return null

  const ids = orders.map((o) => o.id)
  const { data: resultRows } = await supabase
    .from('mvr_results')
    .select('mvr_order_id, license_status, license_class, total_points, violation_count, accident_count')
    .in('mvr_order_id', ids)

  const resultByOrderId = new Map((resultRows ?? []).map((r) => [r.mvr_order_id as string, r]))

  const terminal = (s: string) => s === 'completed' || s === 'needs_review'
  const order =
    orders.find((o) => terminal(o.status) && resultByOrderId.has(o.id)) ?? orders[0]

  const row = resultByOrderId.get(order.id)
  const employerPaidScreening =
    contactMode === 'self' && Boolean((order as { ordered_by_company_id?: string | null }).ordered_by_company_id)
  // Employer-paid: status + outcome only — never surface points/violations on the card.
  const results =
    !employerPaidScreening && row
      ? {
          licenseStatus: row.license_status,
          licenseClass: row.license_class,
          totalPoints: row.total_points,
          violationCount: row.violation_count,
          accidentCount: row.accident_count,
        }
      : null
  return {
    orderId: order.id,
    orderStatus: order.status,
    resultOutcome: (order as { result_outcome?: MvrData['resultOutcome'] }).result_outcome ?? null,
    licenseState: order.dl_state,
    orderedAt: order.created_at,
    completedAt: order.completed_at,
    results,
    employerPaidScreening,
  }
}

async function fetchCdlData(
  supabase: SupabaseClient,
  userId: string,
  contactMode: ProjectedCareerCardContactMode,
  releaseIdentifiers = false,
): Promise<CdlData | null> {
  const [row, license] = await Promise.all([
    getCdlData(supabase, userId),
    getLicenseScan(supabase, userId),
  ])
  if (!row) return null
  // License number is PII. A public share link never includes it. A search-only
  // carrier account does not either. The agency hub does.
  const showLicenseNumber = contactMode === 'self' || (contactMode === 'employer' && releaseIdentifiers)
  return {
    cdlClass: row.cdl_class,
    cdlState: row.cdl_state,
    cdlNumber: showLicenseNumber ? row.cdl_number : null,
    cdlExpiration: row.cdl_expiration,
    endorsements: row.endorsements ?? [],
    restrictions: row.restrictions ?? [],
    licenseOnFile: license?.barcode_status === 'read' && Boolean(license.confirmed_at),
  }
}

async function fetchPortfolioData(supabase: SupabaseClient, userId: string): Promise<PortfolioData | null> {
  const row = await getDevPortfolio(supabase, userId)
  return { portfolioUrl: row?.portfolio_url ?? null }
}

async function fetchGitHubData(
  supabase: SupabaseClient,
  userId: string,
  userAvatarUrl: string | null,
): Promise<GitHubData | null> {
  let row = await getDevGithub(supabase, userId)
  if (!row?.username) return null

  if (!row.data && row.access_token) {
    try {
      const synced = await syncGitHubToDb(supabase, userId, row.access_token, row.username)
      if (synced) row = (await getDevGithub(supabase, userId)) ?? row
    } catch (e) {
      console.error('[PROJECTED CAREER CARD] GitHub self-heal sync failed:', e)
    }
  }

  const d = (row.data ?? {}) as Record<string, unknown>

  const topLanguages = (d.topLanguages ?? []) as Array<{ language: string; count: number; percentage: number }>
  const languages: Record<string, number> = {}
  for (const lang of topLanguages) {
    languages[lang.language] = lang.percentage
  }

  const rawRepos = (d.topRepos ?? []) as Array<{
    name: string
    description: string | null
    stars: number
    language: string | null
    url: string
  }>

  return {
    username: row.username,
    avatarUrl: (d.avatarUrl as string | null) ?? userAvatarUrl,
    bio: (d.bio as string | null) ?? null,
    publicRepos: (d.publicRepos as number) ?? 0,
    followers: (d.followers as number) ?? 0,
    languages,
    topRepos: rawRepos.slice(0, 5).map((r) => ({
      name: r.name,
      description: r.description,
      stars: r.stars,
      language: r.language,
      url: r.url,
    })),
  }
}

async function syncGitHubToDb(
  supabase: SupabaseClient,
  userId: string,
  accessToken: string,
  username: string,
): Promise<boolean> {
  const headers: Record<string, string> = {
    Accept: 'application/vnd.github.v3+json',
    'User-Agent': 'Storm-GitHubSync',
    Authorization: `Bearer ${accessToken}`,
  }

  const [userRes, reposRes] = await Promise.all([
    fetch('https://api.github.com/user', { headers }),
    fetch('https://api.github.com/user/repos?per_page=100&sort=updated', { headers }),
  ])

  const userData = await userRes.json()
  const reposData = await reposRes.json()
  const repos = Array.isArray(reposData) ? reposData : []

  if (userData?.message) {
    console.error('[GITHUB SELF-HEAL] API error:', userData.message)
    return false
  }

  const totalStars = repos.reduce(
    (sum: number, r: Record<string, unknown>) => sum + ((r.stargazers_count as number) || 0),
    0,
  )
  const totalForks = repos.reduce(
    (sum: number, r: Record<string, unknown>) => sum + ((r.forks_count as number) || 0),
    0,
  )
  const privateRepos = repos.filter((r: Record<string, unknown>) => r.private).length

  const langCount: Record<string, number> = {}
  repos.forEach((r: Record<string, unknown>) => {
    const lang = r.language as string | null
    if (lang) langCount[lang] = (langCount[lang] || 0) + 1
  })
  const totalLangs = Object.values(langCount).reduce((a, b) => a + b, 0)
  const topLanguages = Object.entries(langCount)
    .map(([language, count]) => ({
      language,
      count,
      percentage: totalLangs > 0 ? Math.round((count / totalLangs) * 100) : 0,
    }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 10)

  const topRepos = repos
    .filter((r: Record<string, unknown>) => !r.fork)
    .sort(
      (a: Record<string, unknown>, b: Record<string, unknown>) =>
        ((b.stargazers_count as number) || 0) - ((a.stargazers_count as number) || 0),
    )
    .slice(0, 5)
    .map((r: Record<string, unknown>) => ({
      name: r.name as string,
      description: (r.description as string | null) ?? null,
      stars: (r.stargazers_count as number) || 0,
      language: (r.language as string | null) ?? null,
      url: (r.html_url as string) || `https://github.com/${username}/${r.name}`,
      isPrivate: !!r.private,
    }))

  await saveDevGithub(supabase, userId, {
    data: {
      totalRepos: repos.length,
      publicRepos: repos.length - privateRepos,
      privateRepos,
      totalStars,
      totalForks,
      followers: userData.followers || 0,
      following: userData.following || 0,
      avatarUrl: userData.avatar_url || null,
      bio: userData.bio || null,
      topLanguages,
      topRepos,
      syncedAt: new Date().toISOString(),
    },
  })

  console.log(`[GITHUB SELF-HEAL] Synced ${repos.length} repos for user ${userId}`)
  return true
}

async function fetchProjectsData(supabase: SupabaseClient, userId: string): Promise<ProjectsData | null> {
  const { data } = await supabase
    .from('developer_projects')
    .select('id, title, description, tech_stack, live_url, repo_url, is_featured')
    .eq('user_id', userId)
    .order('is_featured', { ascending: false })

  if (!data || data.length === 0) return null
  return {
    projects: data.map((p) => ({
      id: p.id,
      title: p.title,
      description: p.description,
      techStack: p.tech_stack ?? [],
      liveUrl: p.live_url,
      repoUrl: p.repo_url,
      isFeatured: p.is_featured,
    })),
  }
}

/** Map DB row + optional results to the MvrData shape used on the projected card. */
export function toMvrDataFromOrderRow(order: {
  id: string
  status: string
  result_outcome?: MvrData['resultOutcome']
  dl_state: string
  created_at: string
  completed_at: string | null
}, results: {
  license_status: string
  license_class: string
  total_points: number
  violation_count: number
  accident_count: number
} | null): MvrData {
  return {
    orderId: order.id,
    orderStatus: order.status,
    resultOutcome: order.result_outcome ?? null,
    licenseState: order.dl_state,
    orderedAt: order.created_at,
    completedAt: order.completed_at,
    results: results
      ? {
          licenseStatus: results.license_status,
          licenseClass: results.license_class,
          totalPoints: results.total_points,
          violationCount: results.violation_count,
          accidentCount: results.accident_count,
        }
      : null,
  }
}

/** Company-scoped PSP row for employer talent modal (raw result status only until XML parse). */
export function toPspDataFromOrderRow(
  order: {
    id: string
    status: string
    result_outcome?: PspData['resultOutcome']
    dl_state: string
    created_at: string
    completed_at: string | null
  },
  result: { result_status: string } | null,
): PspData {
  return {
    orderId: order.id,
    orderStatus: order.status,
    resultOutcome: order.result_outcome ?? null,
    licenseState: order.dl_state,
    orderedAt: order.created_at,
    completedAt: order.completed_at,
    resultSummary: result ? { resultStatus: result.result_status } : null,
  }
}
