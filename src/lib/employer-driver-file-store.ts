import { getAdminSupabaseClient } from '@/utils/supabase/admin'
import { retentionView, type RetentionView } from '@/lib/employer-file-retention'

type AdminClient = Awaited<ReturnType<typeof getAdminSupabaseClient>>

interface RetentionDbRow {
  employment_status: 'active' | 'inactive'
  ended_at: string | null
  retain_until: string | null
}

function toView(row: RetentionDbRow | null): RetentionView {
  return retentionView(
    row
      ? {
          employmentStatus: row.employment_status,
          endedAt: row.ended_at,
          retainUntilOverride: row.retain_until,
        }
      : null,
  )
}

export async function loadDriverRetention(
  supabase: AdminClient,
  companyId: string,
  candidateUserId: string,
): Promise<RetentionView> {
  const { data } = await supabase
    .from('employer_driver_retention')
    .select('employment_status, ended_at, retain_until')
    .eq('company_id', companyId)
    .eq('candidate_user_id', candidateUserId)
    .maybeSingle()

  return toView(data as RetentionDbRow | null)
}

export async function writeFileAudit(
  supabase: AdminClient,
  entry: {
    companyId: string
    candidateUserId: string
    fileId?: string | null
    actorId: string
    action: 'marked_active' | 'marked_inactive' | 'retain_until_set' | 'disposed'
    note?: string | null
  },
): Promise<void> {
  const { error } = await supabase.from('employer_driver_file_audit').insert({
    company_id: entry.companyId,
    candidate_user_id: entry.candidateUserId,
    file_id: entry.fileId ?? null,
    actor_id: entry.actorId,
    action: entry.action,
    note: entry.note ?? null,
  })
  if (error) console.error('[DRIVER FILES] Audit insert error:', error)
}

export interface CompanyFileRow {
  id: string
  kind: string
  filename: string
  note: string | null
  createdAt: string
}

export interface CompanyDriverFileGroup {
  userId: string
  name: string
  retention: RetentionView
  files: CompanyFileRow[]
}

/**
 * Every driver this company has flagged as holding a DQ file.
 * An upload is optional. The flag is the record.
 */
export async function listCompanyDriverFiles(
  supabase: AdminClient,
  companyId: string,
): Promise<CompanyDriverFileGroup[]> {
  const { data: retentionRows, error } = await supabase
    .from('employer_driver_retention')
    .select('candidate_user_id, employment_status, ended_at, retain_until')
    .eq('company_id', companyId)

  if (error) throw error

  const rows = (retentionRows ?? []) as Array<RetentionDbRow & { candidate_user_id: string }>
  const userIds = rows.map((row) => row.candidate_user_id)
  if (userIds.length === 0) return []

  const [{ data: fileRows }, { data: profiles }] = await Promise.all([
    supabase
      .from('employer_driver_files')
      .select('id, candidate_user_id, kind, filename, note, created_at')
      .eq('company_id', companyId)
      .in('candidate_user_id', userIds)
      .order('created_at', { ascending: false }),
    supabase.from('user_profiles').select('user_id, first_name, last_name').in('user_id', userIds),
  ])

  const nameByUser = new Map<string, string>()
  for (const profile of (profiles ?? []) as Array<{ user_id: string; first_name: string | null; last_name: string | null }>) {
    const name = [profile.first_name, profile.last_name].filter(Boolean).join(' ').trim()
    nameByUser.set(profile.user_id, name || 'Unknown driver')
  }

  const grouped = new Map<string, CompanyDriverFileGroup>()
  for (const row of rows) {
    grouped.set(row.candidate_user_id, {
      userId: row.candidate_user_id,
      name: nameByUser.get(row.candidate_user_id) ?? 'Unknown driver',
      retention: toView(row),
      files: [],
    })
  }

  for (const file of (fileRows ?? []) as Array<{
    id: string
    candidate_user_id: string
    kind: string
    filename: string
    note: string | null
    created_at: string
  }>) {
    grouped.get(file.candidate_user_id)?.files.push({
      id: file.id,
      kind: file.kind,
      filename: file.filename,
      note: file.note,
      createdAt: file.created_at,
    })
  }

  return [...grouped.values()].sort((a, b) => a.name.localeCompare(b.name))
}
