import { NextRequest, NextResponse } from 'next/server'
import { getStormUserIdFromRequest } from '@/lib/auth-session'
import { getAdminSupabaseClient } from '@/utils/supabase/admin'
import { reprojectScreeningOntoApp } from '@/lib/reproject-screening-onto-app'
import { completeDriverApplication } from '@/lib/driver-application-db'
import { completeDotOutreachInvites } from '@/lib/complete-dot-outreach-invites'
import { hashJson } from '@/lib/hash-utils'
import { loadSignatureNameAnchor } from '@/lib/load-signature-name-anchor'
import { signatureFieldError } from '@/lib/signature-name-check'
import { titleCaseForm1Names } from '@/lib/dot-application-format'
import { applicationTypeLabel, normalizeApplicationType } from '@/lib/driver-application-type'

/**
 * POST — final application submit (DOT or non-DOT). Replaces the old `'use server'` submit
 * path, which was unauthenticated and broke whenever a long-lived tab called an
 * action id from a previous deploy. Idempotent: resubmitting the same data just
 * re-stamps the row.
 */
export async function POST(request: NextRequest) {
  try {
    const userId = await getStormUserIdFromRequest(request)
    if (!userId) {
      return NextResponse.json({ error: 'Authentication required' }, { status: 401 })
    }

    const body = await request.json()
    const { form1Data, form2Data, form3Data } = body
    const applicationType = normalizeApplicationType(body.applicationType)
    // A non-DOT application has no Section 2 (driving record, accidents, drug and alcohol).
    const missingSection =
      !form1Data || !form3Data || (applicationType === 'dot' && !form2Data)
    if (missingSection) {
      return NextResponse.json(
        { error: 'Every section of the application is required' },
        { status: 400 },
      )
    }

    const supabase = await getAdminSupabaseClient()
    const anchor = await loadSignatureNameAnchor(supabase, userId)
    const form3 = form3Data as { applicantSignature?: unknown; applicantNamePrinted?: unknown }
    const signedName = typeof form3.applicantSignature === 'string' ? form3.applicantSignature : ''
    const printedName = typeof form3.applicantNamePrinted === 'string' ? form3.applicantNamePrinted : ''
    const nameError =
      signatureFieldError(signedName, anchor, 'signature') ||
      signatureFieldError(printedName, anchor, 'printed')
    if (nameError) {
      return NextResponse.json({ error: nameError }, { status: 400 })
    }

    const applicationData = await reprojectScreeningOntoApp(supabase, userId, {
      form1: titleCaseForm1Names(form1Data),
      form2: form2Data ?? null,
      form3: form3Data,
    })
    const applicationHash = await hashJson(applicationData)
    const application = await completeDriverApplication(
      supabase,
      userId,
      applicationData,
      applicationHash,
      applicationType,
    )

    console.log(
      `[DOT COMPLETE] ${applicationTypeLabel(applicationType)} ${application.id} submitted for ${userId}`,
    )

    // Mark the company's open DOT invites completed. The driver sees the
    // confirmation page either way; this is what tells the employer the work is done.
    // A non-DOT application is not what a DOT invite asked for, so it leaves them open.
    if (applicationType === 'dot') {
      await completeDotOutreachInvites(supabase, userId, application.id)
    }

    return NextResponse.json({
      success: true,
      application: { id: application.id, isComplete: application.is_complete },
    })
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Failed to submit application'
    console.error('[DOT COMPLETE] Error:', error)
    return NextResponse.json({ error: message }, { status: 500 })
  }
}
