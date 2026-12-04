import { NextRequest, NextResponse } from 'next/server'
import { getStormUserIdFromRequest } from '@/lib/auth-session'
import { getEmployerCompanyAccess } from '@/lib/employer-company-access'
import { can, capabilityDeniedMessage } from '@/lib/employer-permissions'
import { defaultRetainUntil, isDateOnly } from '@/lib/employer-file-retention'
import { loadDriverRetention, writeFileAudit } from '@/lib/employer-driver-file-store'
import { getAdminSupabaseClient } from '@/utils/supabase/admin'

export const runtime = 'nodejs'

/**
 * PATCH /api/employer/drivers/[userId]/retention
 * Sets active or inactive, the employment end date, and an optional retain-until.
 * Does not delete files.
 */
export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ userId: string }> },
) {
  try {
    const actorId = await getStormUserIdFromRequest(request)
    const { userId } = await params
    if (!actorId) {
      return NextResponse.json({ error: 'Authentication required' }, { status: 401 })
    }
    if (!userId) {
      return NextResponse.json({ error: 'Driver id is required' }, { status: 400 })
    }

    const body = (await request.json()) as {
      employmentStatus?: unknown
      endedAt?: unknown
      retainUntil?: unknown
    }
    if (body.employmentStatus !== 'active' && body.employmentStatus !== 'inactive') {
      return NextResponse.json({ error: 'Choose active or inactive' }, { status: 400 })
    }

    const supabase = await getAdminSupabaseClient()
    const access = await getEmployerCompanyAccess(supabase, actorId)
    if (!access) {
      return NextResponse.json({ error: 'No company access' }, { status: 403 })
    }
    if (!can(access.companyRole, 'manageCandidates')) {
      return NextResponse.json({ error: capabilityDeniedMessage('manageCandidates') }, { status: 403 })
    }

    const previous = await loadDriverRetention(supabase, access.companyId, userId)
    const { data: existingPrompt } = await supabase
      .from('employer_driver_retention')
      .select('disposal_prompted_until')
      .eq('company_id', access.companyId)
      .eq('candidate_user_id', userId)
      .maybeSingle()

    let endedAt: string | null = null
    let retainUntil: string | null = null
    if (body.employmentStatus === 'inactive') {
      const endedRaw = typeof body.endedAt === 'string' ? body.endedAt : ''
      if (!isDateOnly(endedRaw)) {
        return NextResponse.json({ error: 'Enter the date employment ended' }, { status: 400 })
      }
      endedAt = `${endedRaw}T00:00:00.000Z`
      if (body.retainUntil != null && body.retainUntil !== '') {
        if (typeof body.retainUntil !== 'string' || !isDateOnly(body.retainUntil)) {
          return NextResponse.json({ error: 'Retain-until must be a date' }, { status: 400 })
        }
        retainUntil = body.retainUntil
      }
    }

    const nextRetainDay = endedAt ? (retainUntil ?? defaultRetainUntil(endedAt)) : null
    const alreadyPrompted = existingPrompt?.disposal_prompted_until
      ? String(existingPrompt.disposal_prompted_until).slice(0, 10)
      : null
    // Same keep-through day keeps the "already asked" marker. A new day can ask again.
    const disposalPromptedUntil = nextRetainDay && alreadyPrompted === nextRetainDay ? nextRetainDay : null

    const { error } = await supabase.from('employer_driver_retention').upsert(
      {
        company_id: access.companyId,
        candidate_user_id: userId,
        employment_status: body.employmentStatus,
        ended_at: endedAt,
        retain_until: retainUntil,
        disposal_prompted_until: disposalPromptedUntil,
        updated_at: new Date().toISOString(),
        updated_by: actorId,
      },
      { onConflict: 'company_id,candidate_user_id' },
    )
    if (error) {
      console.error('[DRIVER RETENTION] upsert', error)
      return NextResponse.json({ error: 'Could not save that status' }, { status: 500 })
    }

    if (previous.employmentStatus !== body.employmentStatus) {
      await writeFileAudit(supabase, {
        companyId: access.companyId,
        candidateUserId: userId,
        actorId,
        action: body.employmentStatus === 'inactive' ? 'marked_inactive' : 'marked_active',
        note: body.employmentStatus === 'inactive' && endedAt ? `Ended ${endedAt.slice(0, 10)}.` : null,
      })
    }
    const previousOverride = previous.retainUntilIsManual ? previous.retainUntil : null
    if (retainUntil !== previousOverride) {
      const note =
        body.employmentStatus === 'active'
          ? 'Cleared. Driver is active.'
          : retainUntil
            ? `Keep through ${retainUntil}.`
            : 'Using the three-year default.'
      await writeFileAudit(supabase, {
        companyId: access.companyId,
        candidateUserId: userId,
        actorId,
        action: 'retain_until_set',
        note,
      })
    }

    const retention = await loadDriverRetention(supabase, access.companyId, userId)
    return NextResponse.json({ retention })
  } catch (error) {
    console.error('[DRIVER RETENTION] PATCH', error)
    return NextResponse.json({ error: 'Could not save that status' }, { status: 500 })
  }
}
