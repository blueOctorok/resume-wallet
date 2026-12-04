import { NextRequest, NextResponse } from 'next/server'
import { getStormUserIdFromRequest } from '@/lib/auth-session'
import { getEmployerCompanyAccess } from '@/lib/employer-company-access'
import { can, capabilityDeniedMessage } from '@/lib/employer-permissions'
import { writeFileAudit } from '@/lib/employer-driver-file-store'
import { deleteDocument } from '@/lib/document-storage'
import { getAdminSupabaseClient } from '@/utils/supabase/admin'

export const runtime = 'nodejs'

/**
 * POST /api/employer/drivers/[userId]/files/dispose
 * Deletes the named files and writes an audit note for each one.
 * The caller has to confirm. This route does not decide that the clock is up.
 */
export async function POST(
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

    const body = (await request.json()) as { note?: unknown; fileIds?: unknown }
    const note = typeof body.note === 'string' ? body.note.trim() : ''
    const fileIds = Array.isArray(body.fileIds) ? body.fileIds.filter((id): id is string => typeof id === 'string') : []
    if (!note) {
      return NextResponse.json({ error: 'Add a note before removing these files' }, { status: 400 })
    }
    if (fileIds.length === 0) {
      return NextResponse.json({ error: 'Choose at least one file' }, { status: 400 })
    }

    const supabase = await getAdminSupabaseClient()
    const access = await getEmployerCompanyAccess(supabase, actorId)
    if (!access) {
      return NextResponse.json({ error: 'No company access' }, { status: 403 })
    }
    if (!can(access.companyRole, 'manageCandidates')) {
      return NextResponse.json({ error: capabilityDeniedMessage('manageCandidates') }, { status: 403 })
    }

    const { data: rows, error: readError } = await supabase
      .from('employer_driver_files')
      .select('id, storage_path, filename')
      .eq('company_id', access.companyId)
      .eq('candidate_user_id', userId)
      .in('id', fileIds)

    if (readError) {
      console.error('[DRIVER FILES] dispose read', readError)
      return NextResponse.json({ error: 'Could not remove those files' }, { status: 500 })
    }

    const found = (rows ?? []) as Array<{ id: string; storage_path: string; filename: string }>
    if (found.length !== fileIds.length) {
      return NextResponse.json({ error: 'One of those files is no longer on this driver' }, { status: 404 })
    }

    for (const row of found) {
      const { error: deleteError } = await supabase
        .from('employer_driver_files')
        .delete()
        .eq('id', row.id)
        .eq('company_id', access.companyId)
      if (deleteError) {
        console.error('[DRIVER FILES] dispose delete', deleteError)
        return NextResponse.json({ error: 'Could not remove those files' }, { status: 500 })
      }
      await deleteDocument('employer-driver-files', row.storage_path).catch((error) => {
        console.error('[DRIVER FILES] dispose storage', error)
      })
      await writeFileAudit(supabase, {
        companyId: access.companyId,
        candidateUserId: userId,
        fileId: row.id,
        actorId,
        action: 'disposed',
        note: `${row.filename}: ${note}`,
      })
    }

    return NextResponse.json({ removed: found.length })
  } catch (error) {
    console.error('[DRIVER FILES] dispose', error)
    return NextResponse.json({ error: 'Could not remove those files' }, { status: 500 })
  }
}
