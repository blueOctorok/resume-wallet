import type { SupabaseClient } from '@supabase/supabase-js'
import type { DotApplicationData } from '@/lib/reproject-screening-onto-app'
import {
  normalizeApplicationType,
  type DriverApplicationType,
} from '@/lib/driver-application-type'

/**
 * `driver_applications` writes. Server-only — callers resolve `userId` from the
 * Supabase session first. This used to be a `'use server'` module, which made
 * every export a public POST endpoint keyed on a client-supplied user id.
 */

export interface DriverApplicationRecord {
  id: string
  user_id: string
  application_data: DotApplicationData
  application_hash: string | null
  /** Null until the driver picks DOT or non-DOT. */
  application_type: DriverApplicationType | null
  current_step: number
  is_complete: boolean
  created_at: string
  updated_at: string
}

/**
 * Id of the user's submitted DOT application, or null if they haven't finished
 * one. A submitted non-DOT application does not count: callers use this to
 * decide whether a DOT application request has been met.
 */
export async function findCompletedDotApplicationId(
  supabase: SupabaseClient,
  userId: string,
): Promise<string | null> {
  const { data } = await supabase
    .from('driver_applications')
    .select('id')
    .eq('user_id', userId)
    .eq('is_complete', true)
    .eq('application_type', 'dot')
    .maybeSingle()
  return (data?.id as string | undefined) ?? null
}

/**
 * Upsert the one application row per user with the latest form data.
 *
 * `applicationType` is optional so a caller that does not know the kind leaves
 * it alone. When it differs from the saved kind, the row goes back to
 * not-submitted: the driver signed the other application, not this one.
 */
export async function saveDriverApplication(
  supabase: SupabaseClient,
  userId: string,
  applicationData: DotApplicationData,
  currentStep: number,
  applicationType?: DriverApplicationType,
): Promise<DriverApplicationRecord> {
  const { data: existing, error: fetchError } = await supabase
    .from('driver_applications')
    .select('id, application_type')
    .eq('user_id', userId)
    .maybeSingle()

  if (fetchError) {
    throw new Error(`Failed to check existing application: ${fetchError.message}`)
  }

  const typeChanged =
    Boolean(existing && applicationType) &&
    normalizeApplicationType(existing?.application_type) !== applicationType

  const query = existing
    ? supabase
        .from('driver_applications')
        .update({
          application_data: applicationData,
          current_step: currentStep,
          updated_at: new Date().toISOString(),
          ...(applicationType ? { application_type: applicationType } : {}),
          ...(typeChanged ? { is_complete: false } : {}),
        })
        .eq('user_id', userId)
    : supabase.from('driver_applications').insert({
        user_id: userId,
        application_data: applicationData,
        current_step: currentStep,
        is_complete: false,
        ...(applicationType ? { application_type: applicationType } : {}),
      })

  const { data, error } = await query.select().single()
  if (error) {
    throw new Error(`Failed to ${existing ? 'update' : 'create'} application: ${error.message}`)
  }
  return data as DriverApplicationRecord
}

/** Final submit: persist the data, stamp its content hash, flag complete. Idempotent. */
export async function completeDriverApplication(
  supabase: SupabaseClient,
  userId: string,
  applicationData: DotApplicationData,
  applicationHash: string,
  applicationType: DriverApplicationType,
): Promise<DriverApplicationRecord> {
  await saveDriverApplication(supabase, userId, applicationData, 10, applicationType)

  const { data, error } = await supabase
    .from('driver_applications')
    .update({
      is_complete: true,
      application_hash: applicationHash,
      updated_at: new Date().toISOString(),
    })
    .eq('user_id', userId)
    .select()
    .single()

  if (error) {
    throw new Error(`Failed to mark application as complete: ${error.message}`)
  }
  return data as DriverApplicationRecord
}
