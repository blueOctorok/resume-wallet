'use client'

import { isDotFormDark as isDarkTheme } from '@/lib/dot-form-paper'
import HubSectionPanel from '@/components/hub/HubSectionPanel'
import { useCallback, useEffect, useRef, useState } from 'react'
import dynamic from 'next/dynamic'
import LoadingScreen from '@/components/LoadingScreen'
import BackToHubButton from '@/components/ui/BackToHubButton'
import ProfileConflictModal from '@/components/ProfileConflictModal'
import SyncIndicator, { useSyncIndicator } from '@/components/SyncIndicator'
import { useTheme } from '@/contexts/ThemeContext'
import { useDotApplicationStore, useUIStore } from '@/stores'
import { profileToDotApplication } from '@/lib/profile-mapper'
import type { UnifiedDriverProfile } from '@/types/driver-profile'
import { normalizeForm3Data } from '@/lib/dot-application-hydrate'
import type {
  DotForm1FieldProvenance,
  DotForm2RowProvenance,
  Form1WithProvenance,
  Form2WithProvenance,
} from '@/lib/dot-field-provenance'
import { computeDotVerifiedCoverage } from '@/lib/dot-verified-coverage'
import DotVerifiedMeter from '@/components/driver-application/DotVerifiedMeter'
import type { AttestationBadgeSummary } from '@/lib/dot-attestation-badge'
import {
  mergeResumePrefillIntoDot,
  onlyFilledProfileFields,
} from '@/lib/resume-to-dot-prefill'
import type { DotForm1Data, DotForm2Data, DotForm3Data } from '@/lib/dot-form-mapper'
import Button from '@/components/ui/Button'
import ApplicationTypeModal from '@/components/driver-application/ApplicationTypeModal'
import {
  applicationTypeLabel,
  normalizeApplicationType,
  parseApplicationType,
  type DriverApplicationType,
} from '@/lib/driver-application-type'

// Dynamic imports for code-splitting
const PersonalInfoForm1 = dynamic(
  () => import('@/components/driver-application/PersonalInfoForm1').then((mod) => mod.default),
  { ssr: false, loading: () => <LoadingScreen message='Loading DOT application...' fullScreen={false} /> }
)

const PersonalInfoForm2 = dynamic(
  () => import('@/components/driver-application/PersonalInfoForm2').then((mod) => mod.default),
  { ssr: false, loading: () => <LoadingScreen message='Loading DOT application...' fullScreen={false} /> }
)

const PersonalInfoForm3 = dynamic(
  () => import('@/components/driver-application/PersonalInfoForm3').then((mod) => mod.default),
  { ssr: false, loading: () => <LoadingScreen message='Loading DOT application...' fullScreen={false} /> }
)

const ApplicationSubmitted = dynamic(
  () => import('@/components/driver-application/ApplicationSubmitted').then((mod) => mod.default),
  { ssr: false, loading: () => <LoadingScreen message='Loading application...' fullScreen={false} /> }
)

const ResumeUploadWithPrefill = dynamic(
  () => import('@/components/ResumeUploadWithPrefill'),
  { ssr: false, loading: () => <LoadingScreen message='Loading resume upload...' fullScreen={false} /> }
)

const EmploymentVerificationForm = dynamic(
  () => import('@/components/driver-application/EmploymentVerificationForm').then((mod) => mod.default),
  { ssr: false, loading: () => <LoadingScreen message='Loading verification form...' fullScreen={false} /> }
)

interface DotApplicationFlowProps {
  /** Null while the auth store is still hydrating; every effect below guards on it. */
  sessionUserId: string | null
  onBack: () => void
}

/**
 * DotApplicationFlow - Self-contained DOT application feature.
 *
 * Owns:
 * - The DOT / non-DOT choice (a non-DOT application is Form 1 + Form 3 with
 *   the DOT-only parts hidden; it has no Form 2)
 * - Form 1 / 2 / 3 rendering and step navigation
 * - AI prefill (resume upload)
 * - Profile prefill (from unified driver profile)
 * - Save progress to DB
 * - Final submission
 * - ApplicationSubmitted success screen
 * - EmploymentVerificationForm
 * - ProfileConflictModal
 * - SyncIndicator
 *
 * All state comes from useDotApplicationStore and useUIStore (Zustand).
 * No external state management props needed.
 */
export default function DotApplicationFlow({
  sessionUserId,
  onBack,
}: DotApplicationFlowProps) {
  const { theme } = useTheme()
  const { startSync, syncSuccess, syncError, indicatorProps } = useSyncIndicator()

  // All DOT state from Zustand
  const dotApp = useDotApplicationStore()
  const { showEmploymentVerification, setShowEmploymentVerification } = useUIStore()

  /** Persist can rehydrate *after* first paint — wait so we don't bind, then get John Doe overwritten. */
  const [dotPersistReady, setDotPersistReady] = useState(
    () => useDotApplicationStore.persist?.hasHydrated() ?? true,
  )
  /** False until we merge server application_data (form3 / employment live in DB, not only localStorage). */
  const [dotBootstrapReady, setDotBootstrapReady] = useState(() => !sessionUserId?.trim())
  const [mvrPrefillStatus, setMvrPrefillStatus] = useState<
    'idle' | 'loading' | 'applied' | 'unavailable' | 'error'
  >('idle')
  const mvrPrefillAttemptedRef = useRef(false)
  /**
   * "Which application?" modal. `first` = nothing chosen yet, so closing it
   * leaves the page. `change` = switching the type of an existing application.
   */
  const [typeChooserMode, setTypeChooserMode] = useState<'first' | 'change' | null>(null)
  /** A company is waiting on the DOT application, so non-DOT is not a way to finish that request. */
  const [dotInviteOpen, setDotInviteOpen] = useState(false)
  const isNonDot = dotApp.applicationType === 'non_dot'
  /** Attestation summaries for honesty-tier DOT field badges (no raw JWTs). */
  const [attestationSummaries, setAttestationSummaries] = useState<AttestationBadgeSummary[]>(
    [],
  )

  // Track save reference to detect unsaved changes
  const lastSavedDataRef = useRef<{ form1: unknown; form2: unknown; form3: unknown }>({
    form1: null, form2: null, form3: null,
  })
  // Prevent re-loading profile after first load attempt (reset when wallet changes)
  const profileLoadAttemptedRef = useRef(false)
  const profileWalletRef = useRef<string | null>(null)
  if (profileWalletRef.current !== (sessionUserId ?? null)) {
    profileWalletRef.current = sessionUserId ?? null
    profileLoadAttemptedRef.current = false
    mvrPrefillAttemptedRef.current = false
  }
  // When true, loads from profile even if forms have data (navigating from Resume Builder)
  const forceProfileLoadRef = useRef(false)
  const resetInProgressRef = useRef(false)

  useEffect(() => {
    if (dotPersistReady) return
    const persistApi = useDotApplicationStore.persist
    if (!persistApi) {
      setDotPersistReady(true)
      return
    }
    return persistApi.onFinishHydration(() => setDotPersistReady(true))
  }, [dotPersistReady])

  useEffect(() => {
    if (!dotPersistReady) return
    useDotApplicationStore.getState().bindToUser(sessionUserId?.trim() || null)
  }, [dotPersistReady, sessionUserId])

  // -------------------------------------------------------
  // Attestation summaries for field badge honesty tiers
  // -------------------------------------------------------
  useEffect(() => {
    const w = sessionUserId?.trim()
    if (!w) {
      setAttestationSummaries([])
      return
    }
    let cancelled = false
    ;(async () => {
      try {
        const res = await fetch('/api/attestation/mine')
        if (!res.ok || cancelled) return
        const json = (await res.json()) as { attestations?: AttestationBadgeSummary[] }
        if (!cancelled) setAttestationSummaries(json.attestations ?? [])
      } catch (err) {
        console.warn('[DOT] Failed to load attestation summaries:', err)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [sessionUserId])

  // -------------------------------------------------------
  // Server-first hydrate — DB is source of truth for all three forms (esp. form3 / employers)
  // -------------------------------------------------------
  useEffect(() => {
    const w = sessionUserId?.trim()
    if (!dotPersistReady) return
    if (!w) {
      setDotBootstrapReady(true)
      return
    }
    let cancelled = false
    setDotBootstrapReady(false)
    ;(async () => {
      try {
        await new Promise((r) => setTimeout(r, 80))
        if (cancelled) return

        // Writes `dot` onto a row that has no type, because a company asked for
        // the DOT application. Called after the store has the driver's answers.
        const saveLockedDotType = async () => {
          const store = useDotApplicationStore.getState()
          store.setApplicationType('dot')
          const save = await fetch('/api/driver-applications/save-progress', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              form1Data: store.form1Data,
              form2Data: store.form2Data,
              form3Data: store.form3Data,
              currentStep: store.currentForm || 1,
              applicationType: 'dot',
            }),
          })
          if (!save.ok) throw new Error(`save-progress ${save.status}`)
        }
        const res = await fetch('/api/driver-applications/save-progress', {
          headers: { 'x-wallet-address': w },
        })
        if (!res.ok || cancelled) return
        const json = (await res.json()) as {
          openDotInvite?: boolean
          application?: {
            id: string
            application_data?: { form1?: unknown; form2?: unknown; form3?: unknown }
            current_step?: number
            is_complete?: boolean
            application_type?: string | null
          } | null
        }
        const app = json.application
        const ad = app?.application_data
        const openDotInvite = Boolean(json.openDotInvite)
        if (!cancelled) setDotInviteOpen(openDotInvite)
        const picked = parseApplicationType(app?.application_type)
        // No row yet, or a row something else created (a license scan) before
        // the driver picked. A company waiting on the DOT application does not
        // get a choice: only that application closes their invite.
        const lockToDot = !picked && openDotInvite
        if (!picked && !lockToDot) setTypeChooserMode('first')
        // No server draft — drop leftover persist (Fill test data / submitted from another login).
        if (!app || !ad || (!ad.form1 && !ad.form2 && !ad.form3)) {
          const store = useDotApplicationStore.getState()
          if (
            store.isApplicationCompleted ||
            store.form1Data ||
            store.form2Data ||
            store.form3Data ||
            store.applicationId
          ) {
            store.resetApplication()
          }
          // A driver can pick a type and leave before answering anything. The
          // row then has a type and no answers, and the type still has to load.
          store.setApplicationType(picked ?? 'dot')
          if (lockToDot && !cancelled) await saveLockedDotType()
          return
        }

        const f3 = normalizeForm3Data(ad.form3)
        const step = Number(app.current_step) || 1
        const formStep = step >= 1 && step <= 3 ? step : 3

        useDotApplicationStore.getState().loadFromDatabase({
          applicationId: app.id,
          form1: (ad.form1 as object) ?? null,
          form2: (ad.form2 as object) ?? null,
          form3: (f3 ?? (ad.form3 as object)) ?? null,
          currentStep: formStep,
          isComplete: Boolean(app.is_complete),
          applicationType: normalizeApplicationType(app.application_type),
        })
        lastSavedDataRef.current = {
          form1: ad.form1 ?? null,
          form2: ad.form2 ?? null,
          form3: f3 ?? ad.form3 ?? null,
        }
        useDotApplicationStore.getState().incrementFormResetKey()
        if (lockToDot && !cancelled) await saveLockedDotType()
      } catch (e) {
        console.warn('[DOT] Server bootstrap failed', e)
      } finally {
        if (!cancelled) setDotBootstrapReady(true)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [sessionUserId, dotPersistReady])

  // -------------------------------------------------------
  // P3.7 — Always re-project MVR → Form 1 + Form 2 after bootstrap.
  // Late-MVR path: even if the driver already typed matching values, we
  // overwrite lock paths / MVR rows and stamp badges. Skip only when no MVR.
  // -------------------------------------------------------
  useEffect(() => {
    if (!dotBootstrapReady || !sessionUserId?.trim()) return
    if (mvrPrefillAttemptedRef.current) return

    mvrPrefillAttemptedRef.current = true
    let cancelled = false
    setMvrPrefillStatus('loading')

    ;(async () => {
      try {
        const store = useDotApplicationStore.getState()
        const res = await fetch('/api/driver/prefill-from-mvr', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            existingForm1: store.form1Data,
            existingForm2: store.form2Data,
            existingForm3: store.form3Data,
          }),
        })
        if (cancelled) return
        if (res.status === 404) {
          setMvrPrefillStatus('unavailable')
          return
        }
        if (!res.ok) {
          setMvrPrefillStatus('error')
          return
        }
        const json = (await res.json()) as {
          form1Data?: Record<string, unknown>
          form2Data?: Record<string, unknown>
          form3Data?: Record<string, unknown>
          lockedFieldCount?: number
          mvrAccidentCount?: number
          mvrConvictionCount?: number
          verifiedEmployerCount?: number
        }
        if (!json.form1Data && !json.form2Data && !json.form3Data) {
          setMvrPrefillStatus('unavailable')
          return
        }
        if (json.form1Data) store.setForm1Data(json.form1Data)
        if (json.form2Data) store.setForm2Data(json.form2Data)
        if (json.form3Data) store.setForm3Data(json.form3Data)
        store.incrementFormResetKey()
        setMvrPrefillStatus('applied')
        console.log(
          '[DOT] Screening projection applied:',
          json.lockedFieldCount ?? 0,
          'locked fields,',
          json.mvrAccidentCount ?? 0,
          'accidents,',
          json.mvrConvictionCount ?? 0,
          'convictions,',
          json.verifiedEmployerCount ?? 0,
          'verified employers',
        )
      } catch (e) {
        if (!cancelled) {
          console.warn('[DOT] MVR prefill failed (non-fatal)', e)
          setMvrPrefillStatus('error')
        }
      }
    })()

    return () => {
      cancelled = true
    }
    // Once after bootstrap — always re-apply so late MVR overwrites self-entry
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dotBootstrapReady, sessionUserId])

  // -------------------------------------------------------
  // Profile prefill — load from unified profile into forms
  // Runs when user enters DOT app without existing form data
  // -------------------------------------------------------
  useEffect(() => {
    const loadFromProfile = async () => {
      if (!dotBootstrapReady) return
      if (profileLoadAttemptedRef.current) return
      if (!sessionUserId) return

      profileLoadAttemptedRef.current = true

      // Brief delay so Zustand + server hydrate settle
      await new Promise((r) => setTimeout(r, 50))

      if (!forceProfileLoadRef.current) {
        const hasMeaningfulForm1 =
          dotApp.form1Data &&
          (dotApp.form1Data.firstName ||
            dotApp.form1Data.lastName ||
            dotApp.form1Data.cdlNumber ||
            (dotApp.form1Data.currentLicenses?.length > 0 &&
              dotApp.form1Data.currentLicenses[0]?.licenseNumber))
        const hasMeaningfulForm3 =
          dotApp.form3Data &&
          dotApp.form3Data.employers?.length > 0 &&
          dotApp.form3Data.employers[0]?.name

        if (hasMeaningfulForm1 || hasMeaningfulForm3) return
      }

      if (resetInProgressRef.current) {
        profileLoadAttemptedRef.current = false
        return
      }

      forceProfileLoadRef.current = false

      try {
        const response = await fetch('/api/driver/profile')
        if (!response.ok) return

        const { profile } = await response.json()
        if (!profile) return

        const hasProfileData =
          profile.firstName || profile.lastName || profile.cdlNumber || profile.employmentHistory?.length > 0
        if (!hasProfileData) return

        // Only prefill from resume-sourced profile data
        const profileSource = profile.lastUpdatedFrom || 'unknown'
        const isFromResume =
          profileSource === 'resume_builder' ||
          profileSource === 'uploaded_resume' ||
          profileSource === 'resume'
        if (!isFromResume) return

        const dotData = profileToDotApplication(profile as UnifiedDriverProfile)

        if (dotData.personalInfo || dotData.cdlInfo) {
          dotApp.setForm1Data({
            firstName: dotData.personalInfo?.firstName || '',
            middleName: dotData.personalInfo?.middleName || '',
            lastName: dotData.personalInfo?.lastName || '',
            phone: dotData.personalInfo?.phone || '',
            email: dotData.personalInfo?.email || '',
            dateOfBirth: dotData.personalInfo?.dateOfBirth || '',
            currentMailing: {
              street: dotData.personalInfo?.address || '',
              city: dotData.personalInfo?.city || '',
              state: dotData.personalInfo?.state || '',
              zipCode: dotData.personalInfo?.zipCode || '',
              yearsAtAddress: '',
            },
            currentLicenses: dotData.cdlInfo
              ? [{
                  state: dotData.cdlInfo.cdlState || '',
                  licenseNumber: dotData.cdlInfo.cdlNumber || '',
                  typeClass: dotData.cdlInfo.cdlClass || '',
                  endorsements: dotData.cdlInfo.endorsements?.join(', ') || '',
                  expirationDate: dotData.cdlInfo.cdlExpiration || '',
                }]
              : [],
          })
        }

        const employmentHistory = dotData.employmentHistory ?? []
        if (employmentHistory.length > 0) {
          dotApp.setForm3Data((prev: Record<string, unknown>) => ({
            ...prev,
            employers: employmentHistory.map((emp: Record<string, unknown>) => ({
              name: emp.company || emp.companyName || '',
              phone: emp.supervisorPhone || '',
              email: emp.supervisorEmail || '',
              address: (emp.location as string) || '',
              positionHeld: emp.position || '',
              duties: emp.duties || '',
              fromDate: emp.startDate || '',
              toDate: emp.endDate || 'Present',
              reasonForLeaving: emp.reasonForLeaving || '',
              salary: '',
              gapsInEmployment: '',
              subjectToFMCSR: 'no',
              safetySensitiveFunction: 'no',
              isUnemployment: false,
            })),
          }))
        }

        dotApp.setProfileDataLoaded(true)
        dotApp.setProfileSource(profile.lastUpdatedFrom || 'profile')
        dotApp.setShowPrefillUpload(false)
      } catch (err) {
        console.error('❌ [DOT] Failed to load from profile:', err)
      }
    }

    loadFromProfile()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessionUserId, dotBootstrapReady])

  // -------------------------------------------------------
  // Dirty state tracking for unsaved-changes warning
  // -------------------------------------------------------
  useEffect(() => {
    if (resetInProgressRef.current) return
    const hasData = dotApp.form1Data || dotApp.form2Data || dotApp.form3Data
    if (!hasData) {
      dotApp.setHasUnsavedChanges(false)
      return
    }

    const isDifferent =
      JSON.stringify(dotApp.form1Data) !== JSON.stringify(lastSavedDataRef.current.form1) ||
      JSON.stringify(dotApp.form2Data) !== JSON.stringify(lastSavedDataRef.current.form2) ||
      JSON.stringify(dotApp.form3Data) !== JSON.stringify(lastSavedDataRef.current.form3)

    dotApp.setHasUnsavedChanges(isDifferent)
  }, [dotApp.form1Data, dotApp.form2Data, dotApp.form3Data])

  // Warn before leaving with unsaved changes
  useEffect(() => {
    if (!dotApp.hasUnsavedChanges) return
    const handler = (e: BeforeUnloadEvent) => {
      e.preventDefault()
      e.returnValue = 'You have unsaved changes. Are you sure you want to leave?'
      return e.returnValue
    }
    window.addEventListener('beforeunload', handler)
    return () => window.removeEventListener('beforeunload', handler)
  }, [dotApp.hasUnsavedChanges])

  // -------------------------------------------------------
  // Handlers
  // -------------------------------------------------------
  const saveAllFormsToProfile = useCallback(
    async (showIndicator = true) => {
      if (!sessionUserId) return
      try {
        if (showIndicator) startSync()
        const { form1ToProfile, form2ToProfile, form3ToProfile } = await import('@/lib/dot-form-mapper')
        const profileData = {
          ...(dotApp.form1Data ? form1ToProfile(dotApp.form1Data) : {}),
          ...(dotApp.form2Data ? form2ToProfile(dotApp.form2Data) : {}),
          ...(dotApp.form3Data ? form3ToProfile(dotApp.form3Data) : {}),
        }

        const profileResponse = await fetch('/api/driver/profile', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json'},
        body: JSON.stringify({ profileData, source: 'dot_application' }),
        })
        if (!profileResponse.ok) {
          const errorData = await profileResponse.json()
          throw new Error(errorData.error || 'Failed to save to profile')
        }

        // Save full form data to DB for cross-device persistence
        try {
          await fetch('/api/driver-applications/save-progress', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'x-wallet-address': sessionUserId },
        body: JSON.stringify({
              form1Data: dotApp.form1Data,
              form2Data: dotApp.form2Data,
              form3Data: dotApp.form3Data,
              currentStep: dotApp.currentForm,
              applicationType: dotApp.applicationType,
            }),
          })
        } catch (dbErr) {
          console.warn('⚠️ [DOT] DB save non-fatal:', dbErr)
        }

        // Submitted apps already appear on the career card — re-sync so edits
        // show up without requiring a second Form 3 submit.
        if (useDotApplicationStore.getState().hasSubmittedApplication) {
          try {
            await fetch('/api/driver/sync-from-dot', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ sessionUserId }),
            })
          } catch (syncErr) {
            console.warn('⚠️ [DOT] Post-edit sync-from-dot non-fatal:', syncErr)
          }
        }

        if (showIndicator) syncSuccess()
        lastSavedDataRef.current = {
          form1: dotApp.form1Data,
          form2: dotApp.form2Data,
          form3: dotApp.form3Data,
        }
        dotApp.setHasUnsavedChanges(false)
        return true
      } catch (err) {
        console.error('❌ [DOT] Failed to save forms:', err)
        if (showIndicator) syncError()
        return false
      }
    },
    [sessionUserId, dotApp.form1Data, dotApp.form2Data, dotApp.form3Data, dotApp.currentForm, dotApp.applicationType, startSync, syncSuccess, syncError]
  )

  const handleFormNavigation = useCallback(
    async (formNumber: number) => {
      await saveAllFormsToProfile()
      // Form 1 ends with "go to form 2". A non-DOT application has no Form 2
      // (driving record, accidents, drug and alcohol), so it goes on to Form 3.
      dotApp.setCurrentForm(isNonDot && formNumber === 2 ? 3 : formNumber)
      window.scrollTo({ top: 0, behavior: 'smooth' })
    },
    [saveAllFormsToProfile, dotApp.setCurrentForm, isNonDot]
  )

  /**
   * The driver picked DOT or non-DOT. Saved right away so the choice sticks
   * even if they leave before filling anything in.
   *
   * Switching an existing application clears the signature: they signed the
   * other application. The server also marks the row not-submitted when the
   * type changes, so the two cannot disagree.
   */
  const handleApplicationTypeSelected = useCallback(
    (type: DriverApplicationType) => {
      const store = useDotApplicationStore.getState()
      // Their invite only closes on a DOT application.
      if (dotInviteOpen && type === 'non_dot') {
        setTypeChooserMode(null)
        return
      }
      const isSwitch = typeChooserMode === 'change' && type !== store.applicationType
      setTypeChooserMode(null)
      if (typeChooserMode === 'change' && !isSwitch) return

      const form3Data =
        isSwitch && store.form3Data
          ? { ...store.form3Data, applicantSignature: '', signatureDate: '', signedAt: '' }
          : store.form3Data

      store.setApplicationType(type)
      if (isSwitch) {
        store.setForm3Data(form3Data)
        store.setHasSubmittedApplication(false)
        store.setCurrentForm(1)
        store.incrementFormResetKey()
      }

      fetch('/api/driver-applications/save-progress', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          form1Data: store.form1Data,
          form2Data: store.form2Data,
          form3Data,
          currentStep: isSwitch ? 1 : store.currentForm,
          applicationType: type,
        }),
      })
        .then((res) => {
          if (!res.ok) throw new Error(`save-progress ${res.status}`)
          lastSavedDataRef.current = {
            form1: store.form1Data,
            form2: store.form2Data,
            form3: form3Data,
          }
        })
        .catch((err) => console.warn('[DOT] Could not save the application type yet:', err))
    },
    [typeChooserMode, dotInviteOpen],
  )

  const handleDriverApplicationCompleted = useCallback(async () => {
    if (dotApp.isSubmitting) return
    try {
      dotApp.setSubmissionError(null)
      dotApp.setIsSubmitting(true)

      if (!sessionUserId) {
        alert('Please sign in to submit your application.')
        dotApp.setIsSubmitting(false)
        return
      }
      // A non-DOT application has no Form 2.
      if (!dotApp.form1Data || !dotApp.form3Data || (!isNonDot && !dotApp.form2Data)) {
        alert('Please complete all forms before submitting.')
        dotApp.setIsSubmitting(false)
        return
      }

      // Plain API route, not a server action: survives a deploy between page load
      // and submit, and the server resolves the user from the session. Idempotent,
      // so a resubmit of unchanged data is a success, not a duplicate error.
      const completeResponse = await fetch('/api/driver-applications/complete', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          form1Data: dotApp.form1Data,
          form2Data: dotApp.form2Data,
          form3Data: dotApp.form3Data,
          applicationType: dotApp.applicationType,
        }),
      })
      if (!completeResponse.ok) {
        const body = (await completeResponse.json().catch(() => null)) as { error?: string } | null
        throw new Error(body?.error || 'Failed to save application')
      }

      // Sync DOT data to block tables (for career cards / talent search)
      // This is critical for the name to appear correctly in employer talent search
      try {
        const syncResponse = await fetch('/api/driver/sync-from-dot', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sessionUserId }),
        })
        if (syncResponse.ok) {
          console.log('✅ [DOT] Profile synced from DOT application')
        } else {
          console.warn('⚠️ [DOT] sync-from-dot returned error (non-fatal)')
        }
      } catch (err) {
        console.warn('⚠️ [DOT] Profile sync error (non-fatal):', err)
      }

      // Clear in-progress DOT state from profile (fire-and-forget)
      fetch('/api/driver/profile/clear-dot-progress', {
        method: 'POST',
      }).catch((err) => console.warn('⚠️ [DOT] Clear progress non-fatal:', err))

      dotApp.completeApplication()
      setShowEmploymentVerification(false)
      const { syncDriverHubFromApi } = await import('@/lib/sync-driver-hub-store')
      void syncDriverHubFromApi(sessionUserId)
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Failed to submit application'
      console.error('❌ [DOT] Submission failed:', err)
      dotApp.setSubmissionError(message)
    } finally {
      dotApp.setIsSubmitting(false)
    }
  }, [
    sessionUserId,
    dotApp.form1Data, dotApp.form2Data, dotApp.form3Data, dotApp.applicationType, isNonDot,
    dotApp.isSubmitting, dotApp.setIsSubmitting, dotApp.setSubmissionError,
    dotApp.setCurrentForm, dotApp.completeApplication,
    setShowEmploymentVerification,
  ])

  const handlePrefillSuccess = useCallback(
    async (prefillData: {
      form1Data?: unknown; form2Data?: unknown; form3Data?: unknown; stats?: unknown
    }) => {
      // Read the store here, not from the render closure, so a resume can't
      // merge against a stale draft and wipe an MVR value that just landed.
      const draft = useDotApplicationStore.getState()
      const merged = mergeResumePrefillIntoDot(
        {
          form1: draft.form1Data,
          form2: draft.form2Data,
          form3: draft.form3Data,
        },
        {
          form1Data: (prefillData.form1Data as Partial<DotForm1Data> | null) ?? null,
          form2Data: (prefillData.form2Data as Partial<DotForm2Data> | null) ?? null,
          form3Data: (prefillData.form3Data as Partial<DotForm3Data> | null) ?? null,
        },
      )
      if (merged.form1Data) draft.setForm1Data(merged.form1Data as DotForm1Data)
      if (merged.form2Data) draft.setForm2Data(merged.form2Data as DotForm2Data)
      if (merged.form3Data) draft.setForm3Data(merged.form3Data as DotForm3Data)

      if (sessionUserId) {
        try {
          const { form1ToProfile, form2ToProfile, form3ToProfile } = await import('@/lib/dot-form-mapper')
          const profileData = onlyFilledProfileFields({
            ...(merged.form1Data ? form1ToProfile(merged.form1Data as DotForm1Data) : {}),
            ...(merged.form2Data ? form2ToProfile(merged.form2Data as DotForm2Data) : {}),
            ...(merged.form3Data ? form3ToProfile(merged.form3Data as DotForm3Data) : {}),
          })
          fetch('/api/driver/profile', {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ profileData, source: 'dot_prefill' }),
          }).catch((err) => console.warn('⚠️ [DOT] Prefill profile sync non-fatal:', err))
        } catch (err) {
          console.warn('⚠️ [DOT] Prefill profile sync error (non-fatal):', err)
        }
      }

      draft.setHasPrefilled(true)
      draft.setShowPrefillUpload(false)
      draft.setSubmissionError(null)
      draft.setCurrentForm(1)
      draft.incrementFormResetKey()
    },
    [sessionUserId]
  )

  const handleNavigateBack = useCallback(() => {
    if (dotApp.hasUnsavedChanges) {
      const confirmed = window.confirm(
        'You have unsaved changes in your application. Are you sure you want to leave?\n\nYour changes will be lost.'
      )
      if (!confirmed) return
    }
    dotApp.setHasUnsavedChanges(false)
    onBack()
  }, [dotApp.hasUnsavedChanges, onBack])

  // Resume: live DOT packet on the career card (no second `resumes` row on submit).
  // Legacy auto-create via /api/resumes/create was removed — it duplicated the projection.

  // -------------------------------------------------------
  // Render helpers
  // -------------------------------------------------------
  const renderSubmissionLoading = () => (
    <div
      className={`max-w-4xl mx-auto p-6 ${
        isDarkTheme(theme) ? 'bg-gray-800/50 backdrop-blur-xl' : 'bg-white/80 backdrop-blur-xl'
      } rounded-2xl shadow-2xl relative z-10 border-t-4 ${
        isDarkTheme(theme) ? 'border-indigo-500' : 'border-indigo-600'
      }`}
    >
      <div className='text-center py-12'>
        <div className='flex justify-center mb-4'>
          <div className='animate-spin rounded-full h-16 w-16 border-b-2 border-indigo-500' />
        </div>
        <h1 className={`text-3xl font-bold mb-4 ${isDarkTheme(theme) ? 'text-white' : 'text-gray-900'}`}>
          Saving Application...
        </h1>
        <p className={`text-lg mb-6 ${isDarkTheme(theme) ? 'text-gray-300' : 'text-gray-600'}`}>
          Your driver application is being saved to your profile. This will only take a moment.
        </p>
        <div
          className={`inline-block px-6 py-2 rounded-full text-sm font-medium ${
            isDarkTheme(theme) ? 'bg-teal-500/20 text-teal-400' : 'bg-teal-100 text-teal-700'
          }`}
        >
          Please wait...
        </div>
      </div>
    </div>
  )

  const renderFormStepTabs = () => {
    if (dotApp.isApplicationCompleted || showEmploymentVerification) return null
    // `id` is the form to open. The section number shown is the tab's position,
    // so a non-DOT application reads "Section 1, Section 2" with no gap.
    const steps = [
      { id: 1, short: 'Personal', sublabel: 'Personal Info' },
      ...(isNonDot ? [] : [{ id: 2, short: 'Driving', sublabel: 'Driving & Records' }]),
      { id: 3, short: 'Employment', sublabel: 'Employment & Signature' },
    ]
    return (
      <div className={`mb-6 grid gap-1.5 ${isNonDot ? 'grid-cols-2' : 'grid-cols-3'}`}>
        {steps.map((step, position) => (
          <button
            key={step.id}
            type='button'
            onClick={() => handleFormNavigation(step.id)}
            className={`min-w-0 rounded-lg px-1.5 py-2 text-center transition-colors sm:px-4 sm:py-3 ${
              dotApp.currentForm === step.id
                ? 'bg-[#173150] text-white shadow-sm'
                : 'border-2 border-ironside/30 bg-white text-[#173150] hover:bg-stone-50'
            }`}
          >
            <div className='text-xs font-bold leading-tight sm:text-base'>
              <span className='sm:hidden'>{position + 1}</span>
              <span className='hidden sm:inline'>Section {position + 1}</span>
            </div>
            <div className='mt-0.5 text-[10px] font-medium leading-tight sm:text-sm'>
              <span className='sm:hidden'>{step.short}</span>
              <span className='hidden sm:inline'>{step.sublabel}</span>
            </div>
          </button>
        ))}
      </div>
    )
  }

  const renderFormContent = () => {
    if (dotApp.isSubmitting) return renderSubmissionLoading()

    if (dotApp.isApplicationCompleted && !showEmploymentVerification) {
      return (
        <ApplicationSubmitted
          onEdit={() => {
            useDotApplicationStore.getState().setIsApplicationCompleted(false)
            useDotApplicationStore.getState().setCurrentForm(1)
            window.scrollTo({ top: 0, behavior: 'smooth' })
          }}
          onNavigateToDashboard={() => {
            // Navigate off `dotapp` first. Clearing `isApplicationCompleted` while
            // this flow is still mounted remounts Form 3 for a frame — and because
            // UI store + DOT store updates aren't always batched together, that
            // flash has triggered "Rendered more hooks than during the previous render".
            onBack()
            queueMicrotask(() => {
              const store = useDotApplicationStore.getState()
              store.setHasUnsavedChanges(false)
              store.setIsApplicationCompleted(false)
            })
          }}
          applicationType={dotApp.applicationType}
        />
      )
    }

    if (dotApp.isApplicationCompleted && showEmploymentVerification) {
      return (
        <EmploymentVerificationForm
          userAddress={sessionUserId ?? undefined}
          onComplete={() => {
            setShowEmploymentVerification(false)
            onBack()
            queueMicrotask(() => {
              useDotApplicationStore.getState().setIsApplicationCompleted(false)
            })
          }}
        />
      )
    }

    // Note: key must be passed directly to JSX, not through spread
    const formKey = `form-${dotApp.formResetKey}`
    const form1Provenance =
      (dotApp.form1Data as { _fieldProvenance?: DotForm1FieldProvenance } | null)
        ?._fieldProvenance ?? null
    const form2RowProvenance =
      (dotApp.form2Data as { _rowProvenance?: DotForm2RowProvenance } | null)
        ?._rowProvenance ?? null
    const formProps = {
      onNavigateToForm: handleFormNavigation,
      sessionUserId: sessionUserId ?? undefined,
      onSaveProgress: saveAllFormsToProfile,
    }
    const form1 = (
      <PersonalInfoForm1
        key={formKey}
        {...formProps}
        onDataChange={dotApp.setForm1Data}
        initialData={dotApp.form1Data}
        fieldProvenance={form1Provenance}
        attestations={attestationSummaries}
        applicationType={dotApp.applicationType}
      />
    )

    switch (dotApp.currentForm) {
      case 2:
        return (
          <PersonalInfoForm2
            key={formKey}
            {...formProps}
            onDataChange={dotApp.setForm2Data}
            initialData={dotApp.form2Data}
            rowProvenance={form2RowProvenance}
            attestations={attestationSummaries}
          />
        )
      case 3:
        return (
          <PersonalInfoForm3
            key={formKey}
            {...formProps}
            onComplete={handleDriverApplicationCompleted}
            onDataChange={dotApp.setForm3Data}
            initialData={dotApp.form3Data}
            attestations={attestationSummaries}
            applicationType={dotApp.applicationType}
          />
        )
      default:
        return form1
    }
  }

  // -------------------------------------------------------
  // Render
  // -------------------------------------------------------
  if (!dotBootstrapReady) {
    return (
      <>
        <div className='max-w-4xl mx-auto mb-4'>
          <BackToHubButton onClick={handleNavigateBack} />
        </div>
        <LoadingScreen message='Loading your application…' fullScreen={false} />
      </>
    )
  }

  return (
    <>
      {/* Sync status indicator */}
      {indicatorProps.status !== 'idle' && (
        <div className='fixed top-20 left-1/2 -translate-x-1/2 z-[70]'>
          <SyncIndicator {...indicatorProps} />
        </div>
      )}

      {/* Back button */}
      <div className='max-w-4xl mx-auto mb-4'>
        <BackToHubButton onClick={handleNavigateBack} />
      </div>

      {/* Submission error */}
      {dotApp.submissionError && (
        <div
          className={`max-w-4xl mx-auto mb-6 px-4 py-3 rounded-lg border ${
            isDarkTheme(theme)
              ? 'bg-red-900/20 border-red-500/50 text-red-300'
              : 'bg-red-50 border-red-200 text-red-800'
          }`}
        >
          {dotApp.submissionError}
        </div>
      )}

      {/* AI prefill upload */}
      {dotApp.showPrefillUpload && !dotApp.isApplicationCompleted && (
        <div className='mb-8'>
          <ResumeUploadWithPrefill onPrefillSuccess={handlePrefillSuccess} />
          <div className='text-center mt-6'>
            <button
              onClick={() => {
                dotApp.setShowPrefillUpload(false)
                dotApp.setCurrentForm(1)
              }}
              className={`text-sm underline transition-colors ${
                isDarkTheme(theme) ? 'text-gray-400 hover:text-gray-300' : 'text-gray-600 hover:text-gray-800'
              }`}
            >
              Skip AI prefill and fill manually
            </button>
          </div>
        </div>
      )}

      {/* Forms — paper vault even when the app theme is Dark */}
      {!dotApp.showPrefillUpload && (
        <HubSectionPanel
          isDark={false}
          accent='teal'
          className='dot-app-paper mx-auto max-w-4xl'
          contentClassName='p-4 sm:p-5'
        >
          {mvrPrefillStatus === 'applied' && (
            <div
              className={`max-w-4xl mx-auto mb-6 px-4 py-3 rounded-lg border ${
                isDarkTheme(theme)
                  ? 'bg-teal-900/20 border-teal-500/40 text-teal-200'
                  : 'bg-teal-50 border-teal-200 text-teal-900'
              }`}
            >
              <p className='text-sm font-medium'>
                Screening data applied — identity, license, crashes, and inspections are
                locked with source badges.
              </p>
              <p className='mt-1 text-xs opacity-90'>
                Fields from your MVR/PSP overwrite what you typed (even if the values match)
                and show a verified badge. You can still add extra accident or conviction
                disclosures the reports do not list.
              </p>
            </div>
          )}
          {dotApp.hasSubmittedApplication && !dotApp.isApplicationCompleted && (
            <div className='max-w-4xl mx-auto mb-6 px-4 py-3 rounded-lg border bg-teal-50 border-teal-200 text-teal-900'>
              <p className='text-sm font-medium'>This application is already submitted.</p>
              <p className='mt-1 text-xs opacity-90'>
                Edit any section and save — your career card and employer view update from
                this copy. Issuer-backed MVR/PSP fields stay locked.
              </p>
            </div>
          )}
          {/* The meter scores DOT sections (crashes, inspections) a non-DOT application does not have. */}
          {!dotApp.isApplicationCompleted && !isNonDot && (
            <div className='max-w-4xl mx-auto mb-6'>
              <DotVerifiedMeter
                coverage={computeDotVerifiedCoverage(
                  dotApp.form1Data as Form1WithProvenance | null,
                  dotApp.form2Data as Form2WithProvenance | null,
                  dotApp.form3Data as Record<string, unknown> | null,
                )}
                isDark={false}
              />
            </div>
          )}
          {dotApp.hasPrefilled && !dotApp.isApplicationCompleted && (
            <div
              className={`max-w-4xl mx-auto mb-6 px-4 py-3 rounded-lg border flex items-center justify-between ${
                isDarkTheme(theme)
                  ? 'bg-green-900/20 border-green-500/50 text-green-300'
                  : 'bg-green-50 border-green-200 text-green-800'
              }`}
            >
              <span>Filled from your resume. The file was not saved — review anything still blank.</span>
              <button
                onClick={() => dotApp.setShowPrefillUpload(true)}
                className={`text-xs underline ml-4 ${
                  isDarkTheme(theme) ? 'text-green-400' : 'text-green-600'
                }`}
              >
                Upload different resume
              </button>
            </div>
          )}
          {!dotApp.isApplicationCompleted && !dotApp.isSubmitting && (
            <div className='mb-4 flex items-center justify-between gap-3'>
              <div>
                <p className='text-sm font-semibold text-[#173150]'>
                  {applicationTypeLabel(dotApp.applicationType)}
                </p>
                {dotInviteOpen && (
                  <p className='mt-0.5 text-xs text-[#5c6166]'>
                    {isNonDot
                      ? 'A company asked for the DOT application. Switch to it to finish their request. This one leaves it open.'
                      : 'A company asked for the DOT application, so this one stays a DOT application.'}
                  </p>
                )}
              </div>
              {!(dotInviteOpen && !isNonDot) && (
                <Button variant='ghost' size='sm' onClick={() => setTypeChooserMode('change')}>
                  Change type
                </Button>
              )}
            </div>
          )}
          {renderFormStepTabs()}
          {renderFormContent()}
        </HubSectionPanel>
      )}

      {typeChooserMode && (
        <ApplicationTypeModal
          currentType={typeChooserMode === 'change' ? dotApp.applicationType : undefined}
          onSelect={handleApplicationTypeSelected}
          // Nothing chosen yet means there is no application to show behind the modal.
          onClose={typeChooserMode === 'first' ? onBack : () => setTypeChooserMode(null)}
        />
      )}

      {/* Profile conflict modal */}
      <ProfileConflictModal
        isOpen={dotApp.showProfileConflictModal}
        conflict={dotApp.profileConflict}
        userAddress={sessionUserId}
        onKeepExisting={() => {
          dotApp.setShowProfileConflictModal(false)
          dotApp.setProfileConflict(null)
          dotApp.setHasPrefilled(true)
          dotApp.setShowPrefillUpload(false)
        }}
        onReplaceWithNew={() => {
          dotApp.setShowProfileConflictModal(false)
          dotApp.setProfileConflict(null)
          dotApp.setHasPrefilled(true)
          dotApp.setShowPrefillUpload(false)
        }}
      />
    </>
  )
}

// Export for use in action handlers that need to prefill forms
// page.tsx calls dotAppStore methods directly instead of going through this component
