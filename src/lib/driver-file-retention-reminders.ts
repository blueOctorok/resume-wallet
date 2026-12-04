import type { SupabaseClient } from '@supabase/supabase-js'
import { buildEmail } from '@/lib/email-template'
import { createNotification } from '@/lib/create-notification'
import { can } from '@/lib/employer-permissions'
import { formatStamp, retentionView, shouldPromptDisposal, type RetentionView } from '@/lib/employer-file-retention'
import { getAppBaseUrl } from '@/lib/app-url'
import { isMessagingConfigured, sendEmail } from '@/lib/messaging'

/**
 * Once a day, ask a company about drivers whose three-year keep has passed
 * and who still have files. One note per retain-until date. Nothing is deleted.
 */

const COMPANY_LIMIT = 30

interface RetentionDbRow {
  company_id: string
  candidate_user_id: string
  employment_status: 'active' | 'inactive'
  ended_at: string | null
  retain_until: string | null
  disposal_prompted_until: string | null
}

interface DueDriver {
  companyId: string
  userId: string
  name: string
  view: RetentionView
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

function driverLine(driver: DueDriver): string {
  return `${driver.name} has been inactive since ${formatStamp(driver.view.endedAt)}. The three-year keep ended ${formatStamp(driver.view.retainUntil)}.`
}

export async function runDriverFileRetentionReminders(
  supabase: SupabaseClient,
): Promise<{ companies: number; drivers: number; emailed: number }> {
  const empty = { companies: 0, drivers: 0, emailed: 0 }
  const { data, error } = await supabase
    .from('employer_driver_retention')
    .select('company_id, candidate_user_id, employment_status, ended_at, retain_until, disposal_prompted_until')
    .eq('employment_status', 'inactive')

  if (error) throw error

  const rows = (data ?? []) as RetentionDbRow[]
  const inactive = rows.flatMap((row) => {
    const view = retentionView({
      employmentStatus: row.employment_status,
      endedAt: row.ended_at,
      retainUntilOverride: row.retain_until,
    })
    return view.suggestDispose ? [{ row, view }] : []
  })
  if (inactive.length === 0) return empty

  const candidateIds = [...new Set(inactive.map((item) => item.row.candidate_user_id))]
  const { data: fileRows, error: fileError } = await supabase
    .from('employer_driver_files')
    .select('company_id, candidate_user_id')
    .in('candidate_user_id', candidateIds)
  if (fileError) throw fileError

  const fileCounts = new Map<string, number>()
  for (const file of (fileRows ?? []) as Array<{ company_id: string; candidate_user_id: string }>) {
    const key = `${file.company_id}:${file.candidate_user_id}`
    fileCounts.set(key, (fileCounts.get(key) ?? 0) + 1)
  }

  const ready = inactive.filter((item) =>
    shouldPromptDisposal(
      item.view,
      item.row.disposal_prompted_until,
      fileCounts.get(`${item.row.company_id}:${item.row.candidate_user_id}`) ?? 0,
    ),
  )
  if (ready.length === 0) return empty

  const { data: profiles, error: profileError } = await supabase
    .from('user_profiles')
    .select('user_id, first_name, last_name')
    .in('user_id', [...new Set(ready.map((item) => item.row.candidate_user_id))])
  if (profileError) throw profileError

  const nameByUser = new Map<string, string>()
  for (const profile of (profiles ?? []) as Array<{ user_id: string; first_name: string | null; last_name: string | null }>) {
    const name = [profile.first_name, profile.last_name].filter(Boolean).join(' ').trim()
    nameByUser.set(profile.user_id, name || 'A driver')
  }

  const byCompany = new Map<string, DueDriver[]>()
  for (const item of ready) {
    const driver: DueDriver = {
      companyId: item.row.company_id,
      userId: item.row.candidate_user_id,
      name: nameByUser.get(item.row.candidate_user_id) ?? 'A driver',
      view: item.view,
    }
    const list = byCompany.get(driver.companyId) ?? []
    list.push(driver)
    byCompany.set(driver.companyId, list)
  }

  const companyIds = [...byCompany.keys()].slice(0, COMPANY_LIMIT)
  const { data: members, error: memberError } = await supabase
    .from('company_members')
    .select('user_id, company_id, role')
    .in('company_id', companyIds)
    .eq('is_active', true)
    .not('accepted_at', 'is', null)
  if (memberError) throw memberError

  const recipientsByCompany = new Map<string, string[]>()
  for (const member of (members ?? []) as Array<{ user_id: string; company_id: string; role: string | null }>) {
    if (!can(member.role, 'manageCandidates')) continue
    const list = recipientsByCompany.get(member.company_id) ?? []
    list.push(member.user_id)
    recipientsByCompany.set(member.company_id, list)
  }

  const recipientIds = [...new Set([...recipientsByCompany.values()].flat())]
  const emailByUser = new Map<string, string>()
  if (recipientIds.length > 0) {
    const { data: users, error: userError } = await supabase
      .from('users')
      .select('id, email')
      .in('id', recipientIds)
    if (userError) throw userError
    for (const user of (users ?? []) as Array<{ id: string; email: string | null }>) {
      if (user.email?.trim()) emailByUser.set(user.id, user.email.trim())
    }
  }

  const hubUrl = `${getAppBaseUrl()}/`
  let companies = 0
  let drivers = 0
  let emailed = 0

  for (const companyId of companyIds) {
    const dueDrivers = byCompany.get(companyId) ?? []
    const recipients = recipientsByCompany.get(companyId) ?? []
    if (dueDrivers.length === 0 || recipients.length === 0) continue

    const lines = dueDrivers.map(driverLine)
    const shown = lines.slice(0, 5)
    const extra = lines.length - shown.length
    const summary = extra > 0 ? `${shown.join(' ')} And ${extra} more.` : shown.join(' ')
    const title = 'Driver files are past the three-year keep'
    const body = `${summary} Open driver files if you want to remove them.`
    const htmlLines = dueDrivers
      .slice(0, 5)
      .map((driver) => `<p style="margin:0 0 8px;">${escapeHtml(driverLine(driver))}</p>`)
      .join('')
    const htmlExtra = extra > 0 ? `<p style="margin:0;">And ${extra} more.</p>` : ''

    let reached = false
    for (const userId of recipients) {
      await createNotification({
        userId,
        type: 'file_retention',
        title,
        body,
        actionUrl: hubUrl,
        data: { companyId, driverIds: dueDrivers.map((driver) => driver.userId) },
      })
      reached = true

      const email = emailByUser.get(userId)
      if (!isMessagingConfigured() || !email) continue
      const result = await sendEmail({
        type: 'file_retention',
        to: email,
        subject: title,
        html: buildEmail({
          preheader: 'A driver file is past the three-year keep',
          headerEyebrow: 'Driver files',
          headerTitle: 'Past the three-year keep',
          bodyHtml: `${htmlLines}${htmlExtra}<p style="margin:16px 0 0;">Nothing is removed until someone on your team confirms it.</p>`,
          ctaLabel: 'Open driver files',
          ctaUrl: hubUrl,
        }),
      })
      if (result.ok) emailed += 1
    }

    if (!reached) continue

    for (const driver of dueDrivers) {
      const { error: markError } = await supabase
        .from('employer_driver_retention')
        .update({ disposal_prompted_until: driver.view.retainUntil })
        .eq('company_id', companyId)
        .eq('candidate_user_id', driver.userId)
      if (markError) {
        console.error('[FILE RETENTION] prompt mark', markError)
        continue
      }
      drivers += 1
    }
    companies += 1
  }

  return { companies, drivers, emailed }
}
