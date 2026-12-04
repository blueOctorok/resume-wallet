import { NextRequest, NextResponse } from 'next/server'
import { getStormUserIdFromRequest } from '@/lib/auth-session'
import { getEmployerCompanyAccess } from '@/lib/employer-company-access'
import { listCompanyDriverFiles } from '@/lib/employer-driver-file-store'
import { getAdminSupabaseClient } from '@/utils/supabase/admin'

export const runtime = 'nodejs'

/** GET /api/employer/driver-files — every company file, grouped by driver. */
export async function GET(request: NextRequest) {
  try {
    const actorId = await getStormUserIdFromRequest(request)
    if (!actorId) {
      return NextResponse.json({ error: 'Authentication required' }, { status: 401 })
    }

    const supabase = await getAdminSupabaseClient()
    const access = await getEmployerCompanyAccess(supabase, actorId)
    if (!access) {
      return NextResponse.json({ error: 'No company access' }, { status: 403 })
    }

    const drivers = await listCompanyDriverFiles(supabase, access.companyId)
    return NextResponse.json({ drivers })
  } catch (error) {
    console.error('[DRIVER FILES] list', error)
    return NextResponse.json({ error: 'Could not load driver files' }, { status: 500 })
  }
}
