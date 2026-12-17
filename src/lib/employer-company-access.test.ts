import { describe, expect, it, vi } from 'vitest'
import { isApprovedCompanyStatus, isCompanyApproved } from '@/lib/employer-company-access'

/** Fake Supabase client whose `companies` lookup resolves to `row`. */
const supabaseReturning = (row: { status: string | null } | null) =>
  ({
    from: vi.fn(() => ({
      select: vi.fn(() => ({
        eq: vi.fn(() => ({ maybeSingle: vi.fn(async () => ({ data: row })) })),
      })),
    })),
  }) as never

describe('isApprovedCompanyStatus', () => {
  it('approves only an active company', () => {
    expect(isApprovedCompanyStatus('active')).toBe(true)
    expect(isApprovedCompanyStatus('pending')).toBe(false)
    expect(isApprovedCompanyStatus('suspended')).toBe(false)
    expect(isApprovedCompanyStatus('rejected')).toBe(false)
  })

  it('treats a missing status as active, the same as the employer hub', () => {
    expect(isApprovedCompanyStatus(null)).toBe(true)
  })
})

describe('isCompanyApproved', () => {
  it('lets an active company through and stops a pending one', async () => {
    expect(await isCompanyApproved(supabaseReturning({ status: 'active' }), 'co-1')).toBe(true)
    expect(await isCompanyApproved(supabaseReturning({ status: 'pending' }), 'co-1')).toBe(false)
  })

  it('fails closed when the company row cannot be read', async () => {
    expect(await isCompanyApproved(supabaseReturning(null), 'co-1')).toBe(false)
  })
})
