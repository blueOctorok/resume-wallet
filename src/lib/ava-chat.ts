import { useMemo, useEffect, useState } from 'react'
import { useInstalledBlocks, useHubOnboarding } from '@/stores/hub-blocks-store'
import { useDriverHubStore } from '@/stores/driver-hub-store'
import type {
  HubContext,
  EmployerHubContext,
  BlockContext,
  SimpleModeContext,
} from '@/lib/ava-context'
import { useAuthStore } from '@/stores'
import { useEmploymentVerificationBlockStore } from '@/stores/employment-verification-block-store'
import type { StormiJobSuggestion } from '@/lib/ava-job-suggestions'
import type { StormiAutoWelcomeMode } from '@/lib/ava-auto-welcome'
import type { StormiConversationTurn } from '@/lib/ava-conversation'
import type { StormiInterviewPrepPayload } from '@/lib/stormi-interactive-types'

export type { StormiConversationTurn } from '@/lib/ava-conversation'

export type { EmployerHubContext } from '@/lib/ava-context'

export type { StormiInterviewPrepPayload } from '@/lib/stormi-interactive-types'

export interface ChatMessage {
  role: 'user' | 'ava'
  text: string
  /** External jobs Stormi surfaced this turn (View listing + Apply with Career Card). */
  jobSuggestions?: StormiJobSuggestion[]
  /** Interactive practice (e.g. interview MCQ) — rendered as clickable UI in the thread. */
  interviewPrep?: StormiInterviewPrepPayload
  /** User picked this choice id for `interviewPrep` (shows feedback; optional follow-up line). */
  interviewPrepSelectedId?: string
}

export interface StormiUsageInfo {
  dailyRemaining: number
  credits: number
  totalMessages: number
  model: 'sonnet' | 'haiku' | null
}

/** Thrown when the user is out of free messages and credits */
export class OutOfCreditsError extends Error {
  usage: StormiUsageInfo
  constructor(message: string, usage: StormiUsageInfo) {
    super(message)
    this.name = 'OutOfCreditsError'
    this.usage = usage
  }
}

export interface StormiResponse {
  reply: string
  usage: StormiUsageInfo
  jobSuggestions?: StormiJobSuggestion[]
}

/**
 * Derives block completion status from the hub store data.
 * Each block type has its own "complete" condition based on
 * what data actually exists in the store.
 */
/** The application block keeps its registry name until the driver picks non-DOT. */
function stormiBlockLabel(
  blockType: string,
  definitionLabel: string | undefined,
  applications: Array<{ applicationType?: string | null }>,
): string {
  if (blockType === 'driver-dot-application' && applications.some((app) => app.applicationType === 'non_dot')) {
    return 'Non-DOT application'
  }
  return definitionLabel ?? blockType
}

function deriveBlockStatus(
  blockType: string,
  hubStore: {
    resumes: Array<{ sourceRole?: string }>
    dotApplications: Array<{ isComplete?: boolean }>
    mvrRecords: Array<{ orderStatus?: string }>
    pspRecords: Array<{ orderStatus?: string }>
    portfolio: { portfolioUrl: string | null } | null
    github: { username: string | null } | null
    driverDocuments: { count: number } | null
    licenseOnFile?: boolean
    licenseStarted?: boolean
  },
): 'complete' | 'in-progress' | 'empty' {
  switch (blockType) {
    case 'storm-resume':
      return hubStore.resumes.length > 0 ? 'complete' : 'empty'
    case 'driver-resume':
      return hubStore.resumes.some((r) => r.sourceRole === 'driver') ? 'complete' : 'empty'
    case 'developer-resume':
      return hubStore.resumes.some((r) => r.sourceRole === 'developer') ? 'complete' : 'empty'
    case 'driver-dot-application': {
      const complete = hubStore.dotApplications.some((a) => a.isComplete)
      const started = hubStore.dotApplications.length > 0
      return complete ? 'complete' : started ? 'in-progress' : 'empty'
    }
    case 'driver-mvr': {
      const completed = hubStore.mvrRecords.some(
        (m) => m.orderStatus === 'completed' || m.orderStatus === 'needs_review'
      )
      const processing = hubStore.mvrRecords.length > 0
      return completed ? 'complete' : processing ? 'in-progress' : 'empty'
    }
    case 'driver-psp': {
      const completed = hubStore.pspRecords.some(
        (p) => p.orderStatus === 'completed' || p.orderStatus === 'needs_review'
      )
      const processing = hubStore.pspRecords.length > 0
      return completed ? 'complete' : processing ? 'in-progress' : 'empty'
    }
    case 'developer-portfolio':
      return hubStore.portfolio?.portfolioUrl ? 'complete' : 'empty'
    case 'developer-github':
      return hubStore.github?.username ? 'complete' : 'empty'
    case 'driver-license':
      return hubStore.licenseOnFile ? 'complete' : hubStore.licenseStarted ? 'in-progress' : 'empty'
    case 'driver-documents':
      return (hubStore.driverDocuments?.count ?? 0) > 0 ? 'complete' : 'empty'
    case 'general-resume':
      return hubStore.resumes.some((r) => r.sourceRole === 'general') ? 'complete' : 'empty'
    default:
      return 'empty'
  }
}

export function useHubContext(): HubContext {
  const onboarding = useHubOnboarding()
  const installedBlocks = useInstalledBlocks()
  const resumes = useDriverHubStore((s) => s.resumes)
  const dotApplications = useDriverHubStore((s) => s.dotApplications)
  const mvrRecords = useDriverHubStore((s) => s.mvrRecords)
  const pspRecords = useDriverHubStore((s) => s.pspRecords)
  const portfolio = useDriverHubStore((s) => s.portfolio)
  const github = useDriverHubStore((s) => s.github)
  const driverDocuments = useDriverHubStore((s) => s.driverDocuments)
  const dqFile = useDriverHubStore((s) => s.dqFile)
  const stats = useDriverHubStore((s) => s.stats)
  const evRequests = useEmploymentVerificationBlockStore((s) => s.requests)
  const fetchEv = useEmploymentVerificationBlockStore((s) => s.fetch)
  const licenseItem = dqFile?.items.find((item) => item.id === 'dl_images')

  const hubStore = {
    resumes,
    dotApplications,
    mvrRecords,
    pspRecords,
    portfolio,
    github,
    driverDocuments,
    licenseOnFile: licenseItem?.status === 'complete',
    licenseStarted: licenseItem?.status === 'in_progress',
  }

  const [daysSinceLastVisit, setDaysSinceLastVisit] = useState<number | null | undefined>(undefined)
  // Stormi reads the EV store. Load it once per mount so a driver who has not
  // opened the block yet still gets a contact or exhausted nudge.
  useEffect(() => {
    void fetchEv()
  }, [fetchEv])
  useEffect(() => {
    const key = 'storm_candidate_hub_last_visit_ts'
    try {
      const prev = localStorage.getItem(key)
      const now = Date.now()
      if (prev) {
        const n = parseInt(prev, 10)
        setDaysSinceLastVisit(Number.isNaN(n) ? null : Math.floor((now - n) / 86400000))
      } else {
        setDaysSinceLastVisit(null)
      }
      localStorage.setItem(key, String(now))
    } catch {
      setDaysSinceLastVisit(null)
    }
  }, [])

  const incompleteBlocks = useMemo(() => {
    return installedBlocks
      .filter((b) => deriveBlockStatus(b.blockType, hubStore) !== 'complete')
      .map((b) => {
        const st = deriveBlockStatus(b.blockType, hubStore)
        return {
          blockType: b.blockType,
          label: stormiBlockLabel(b.blockType, b.definition?.label, hubStore.dotApplications),
          hint:
            st === 'in-progress'
              ? 'In progress — finish the remaining steps.'
              : 'Empty — add the main details employers expect.',
        }
      })
  }, [installedBlocks, resumes, dotApplications, mvrRecords, pspRecords, portfolio, github])

  const verifiedBlockCount = useMemo(() => {
    let n = 0
    // DEC-2026-05-014: resumes are self-reported — never count as verified blocks
    if (mvrRecords.some((m) => m.orderStatus === 'completed' || m.orderStatus === 'needs_review')) n += 1
    if (pspRecords.some((p) => p.orderStatus === 'completed' || p.orderStatus === 'needs_review')) n += 1
    return n
  }, [mvrRecords, pspRecords])

  return {
    occupation: onboarding?.occupation,
    seekingReason: onboarding?.seekingReason,
    extraContext: onboarding?.extraContext ?? null,
    installedBlocks: installedBlocks.map((b) => ({
      blockType: b.blockType,
      label: stormiBlockLabel(b.blockType, b.definition?.label, dotApplications),
      status: deriveBlockStatus(b.blockType, hubStore),
    })),
    cardViewsThisWeek: stats?.careerCardViewsThisWeek,
    cardViewsTotal: stats?.careerCardViewsTotal,
    distinctCompaniesThisWeek: stats?.distinctCompaniesThisWeek,
    viewerStates: stats?.viewerStates,
    profileCompleteness: stats?.profileCompleteness,
    daysSinceLastVisit,
    incompleteBlocks,
    verifiedBlockCount,
    attestationCount: stats?.attestationCount ?? 0,
    totalInstalledBlockCount: installedBlocks.length,
    evOutreach: {
      needsContact: evRequests.filter(
        (r) =>
          r.contactResearchStatus === 'pending' ||
          r.contactResearchStatus === 'not_found' ||
          (!r.previousEmployerEmail &&
            (r.status === 'VERIFICATION_REQUESTED' || r.status === 'VERIFICATION_IN_PROGRESS')),
      ).length,
      exhausted: evRequests.filter((r) => r.status === 'ATTEMPTS_EXHAUSTED').length,
      awaitingReply: evRequests.filter(
        (r) =>
          (r.status === 'VERIFICATION_REQUESTED' || r.status === 'VERIFICATION_IN_PROGRESS') &&
          Boolean(r.previousEmployerEmail) &&
          r.contactResearchStatus !== 'pending',
      ).length,
    },
  }
}

export type SendToStormiPayload =
  | {
      message: string
      sessionUserId?: string | null
      audience?: 'candidate'
      hubContext: HubContext
      blockContext?: BlockContext
      /** Guided (Simple) mode — job + fit snapshot; switches server to co-pilot system prompt */
      simpleModeContext?: SimpleModeContext
      /**
       * One-shot opening turn for Guided mode — server sends a synthetic user
       * line and returns assistant-only copy (no job tools, keeps JSON tight).
       */
      simpleModeBootstrap?: boolean
      /** Prior turns only (excludes current `message`). Enables multi-turn memory. */
      conversationHistory?: StormiConversationTurn[]
      /** Server records completion on `users` — cross-device idempotency */
      autoWelcome?: StormiAutoWelcomeMode
    }
  | {
      message: string
      sessionUserId?: string | null
      audience: 'employer'
      employerContext: EmployerHubContext
      conversationHistory?: StormiConversationTurn[]
      autoWelcome?: StormiAutoWelcomeMode
    }

export async function sendToStormi(payload: SendToStormiPayload): Promise<StormiResponse> {
  const { message, sessionUserId } = payload
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  }
  if (sessionUserId) {
    headers['x-wallet-address'] = sessionUserId
  }

  const autoWelcome =
    payload.autoWelcome !== undefined ? { autoWelcome: payload.autoWelcome } : {}

  const history =
    'conversationHistory' in payload && payload.conversationHistory?.length
      ? { conversationHistory: payload.conversationHistory }
      : {}

  const body =
    payload.audience === 'employer'
      ? {
          message,
          audience: 'employer',
          employerContext: payload.employerContext,
          ...history,
          ...autoWelcome,
        }
      : {
          message,
          hubContext: payload.hubContext,
          audience: 'candidate' as const,
          ...(payload.blockContext ? { blockContext: payload.blockContext } : {}),
          ...(payload.simpleModeContext ? { simpleModeContext: payload.simpleModeContext } : {}),
          ...(payload.simpleModeBootstrap ? { simpleModeBootstrap: true } : {}),
          ...history,
          ...autoWelcome,
        }

  const res = await fetch('/api/ai/chat', {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
  })

  if (res.status === 402) {
    const data = await res.json().catch(() => ({}))
    throw new OutOfCreditsError(
      data.message || 'You\'ve used your free messages today. Purchase credits to continue.',
      data.usage ?? { dailyRemaining: 0, credits: 0, totalMessages: 0, model: null },
    )
  }

  if (!res.ok) {
    const err = await res.json().catch(() => ({}))
    throw new Error(err.error || 'Failed to reach the assistant')
  }

  const data = await res.json()
  return {
    reply: data.reply,
    usage: data.usage ?? { dailyRemaining: 10, credits: 0, totalMessages: 0, model: 'sonnet' },
    ...(Array.isArray(data.jobSuggestions) && data.jobSuggestions.length > 0
      ? { jobSuggestions: data.jobSuggestions as StormiJobSuggestion[] }
      : {}),
  }
}

/** Hook to get the wallet address for Stormi requests */
export function useStormiWallet(): string | null {
  return useAuthStore((s) => s.sessionUserId)
}
