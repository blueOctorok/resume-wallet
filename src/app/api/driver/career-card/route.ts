import { NextRequest, NextResponse } from 'next/server'
import { getAdminSupabaseClient } from '@/utils/supabase/admin'
import { resolveResumeDocumentSignedUrl } from '@/lib/document-storage'
import { getStormUserIdFromRequest } from '@/lib/auth-session'
import { getCdlData, getDriverEmployment, getSkills, getEducation, getDevGithub, getDevPortfolio, getDevProfile } from '@/lib/block-data'
import { parseApplicationType } from '@/lib/driver-application-type'

/**
 * GET /api/driver/career-card
 *
 * Returns legacy **CareerCardData** for **DriverShell** self-view only.
 * Employer talent and candidate hub use **ProjectedCareerCard** via `/api/career-card` and `/api/employer/talent/[userId]`.
 *
 * No company context is included — pendingRequests and existingApplication
 * are always empty since this is a self-view.
 */
export async function GET(request: NextRequest) {
  try {
    const authUserId = await getStormUserIdFromRequest(request)

    if (!authUserId) {
      return NextResponse.json({ error: 'Authentication required' }, { status: 401 })
    }

    const supabase = await getAdminSupabaseClient()

    const { data: user } = await supabase
      .from('users')
      .select('id, email, role, created_at')
      .eq('id', authUserId)
      .single()

    if (!user) {
      return NextResponse.json({ error: 'User not found' }, { status: 404 })
    }

    const userId = user.id

    const { data: userProfile } = await supabase
      .from('user_profiles')
      .select('first_name, last_name, avatar_url, headline, email, phone, city, state, professional_summary')
      .eq('user_id', userId)
      .maybeSingle()

    // Career card view — aggregates profile, resume, DOT app, MVR flags
    const { data: careerCard, error: cardError } = await supabase
      .from('career_cards')
      .select('*')
      .eq('user_id', userId)
      .single()

    if (cardError || !careerCard) {
      // User exists but has no career card entry yet (no profile data) —
      // return a minimal empty card rather than 404
      return NextResponse.json({
        success: true,
        careerCard: {
          userId,
          role: user.role,
          name: 'Unknown',
          email: user.email,
          phone: null,
          location: null,
          memberSince: user.created_at,
          profile: null,
          resume: null,
          driverApplication: null,
          mvr: null,
          workHistory: [],
          verifications: [],
          completenessScore: 0,
          workHistoryCount: 0,
          verifiedJobsCount: 0,
          hasProfile: false,
          hasResume: false,
          hasDriverApp: false,
          hasMvr: false,
          hasWorkHistory: false,
          pendingRequests: [],
          existingApplication: null,
          hasBgcheckConsent: false,
          bgcheckConsentSignedAt: null,
        },
      })
    }

    // Build driver profile from block tables
    const [cdl, employment, skills, education] = await Promise.all([
      getCdlData(supabase, userId),
      getDriverEmployment(supabase, userId),
      getSkills(supabase, userId),
      getEducation(supabase, userId),
    ])

    const driverProfile = (cdl || employment.length > 0) ? {
      professional_summary: userProfile?.professional_summary ?? null,
      cdl_class: cdl?.cdl_class ?? null,
      cdl_state: cdl?.cdl_state ?? null,
      cdl_number: cdl?.cdl_number ?? null,
      cdl_expiration: cdl?.cdl_expiration ?? null,
      endorsements: cdl?.endorsements ?? [],
      restrictions: cdl?.restrictions ?? [],
      employment_history: employment,
      education,
      skills,
      share_token: null,
      share_settings: null,
    } : null

    // Developer profile from block tables (if no driver profile)
    async function loadDeveloperProfile() {
      const [devProfile, devGithub, devPortfolio] = await Promise.all([
        getDevProfile(supabase, userId),
        getDevGithub(supabase, userId),
        getDevPortfolio(supabase, userId),
      ])
      if (!devProfile && !devGithub && !devPortfolio) return null
      return {
        professional_summary: userProfile?.professional_summary ?? devProfile?.bio ?? null,
        years_experience: devProfile?.years_experience ?? null,
        employment_history: devProfile?.employment_history ?? [],
        github_url: devGithub?.username ? `https://github.com/${devGithub.username}` : null,
        linkedin_url: devPortfolio?.linkedin_url ?? null,
        portfolio_url: devPortfolio?.portfolio_url ?? null,
        skills: [],
        education: [],
        share_token: null,
        share_settings: null,
      }
    }

    const developerProfile = driverProfile ? null : await loadDeveloperProfile()

    // Resume
    const resume = careerCard.resume_id
      ? (
          await supabase
            .from('resumes')
            .select('id, title, filename, ipfs_hash, storage_path, verification_status, blockchain_tx_hash, structured_data, created_at')
            .eq('id', careerCard.resume_id)
            .single()
        ).data
      : null

    // DOT application
    const driverApplication = careerCard.driver_application_id
      ? (
          await supabase
            .from('driver_applications')
            .select('id, application_type, verification_status, is_complete, created_at, blockchain_tx_hash')
            .eq('id', careerCard.driver_application_id)
            .single()
        ).data
      : null

    // MVR
    async function loadMvr(mvrOrderId: string) {
      const { data: mvr } = await supabase
        .from('mvr_orders')
        .select('id, status, dl_state, created_at, completed_at, ordered_by_company_id')
        .eq('id', mvrOrderId)
        .single()
      if (!mvr) return null

      const { data: mvrResults } = await supabase
        .from('mvr_results')
        .select('id, license_status, license_class, total_points, violation_count, accident_count')
        .eq('mvr_order_id', mvr.id)
        .single()
      return { order: mvr, results: mvrResults, wasOrderedByEmployer: !!mvr.ordered_by_company_id }
    }

    const mvrData = careerCard.latest_mvr_id ? await loadMvr(careerCard.latest_mvr_id) : null

    // Employment verifications
    const { data: verifications } = await supabase
      .from('employment_verification_requests')
      .select(
        'id, previous_employer_name, claimed_position, claimed_start_date, claimed_end_date, status, verified_at',
      )
      .eq('driver_id', userId)
      .order('created_at', { ascending: false })

    // Construct response — same shape as /api/employer/talent/[userId]
    const upName = [userProfile?.first_name, userProfile?.last_name].filter(Boolean).join(' ')
    const effectiveRole = driverProfile ? 'driver' : developerProfile ? 'developer' : user.role

    return NextResponse.json({
      success: true,
      careerCard: {
        userId: user.id,
        role: effectiveRole,
        name: upName || careerCard.full_name || 'Unknown',
        avatarUrl: userProfile?.avatar_url ?? null,
        email: userProfile?.email || user.email,
        phone: userProfile?.phone || null,
        location: userProfile?.city && userProfile?.state
          ? `${userProfile.city}, ${userProfile.state}`
          : careerCard.state || null,
        memberSince: user.created_at,

        profile: driverProfile || developerProfile ? { ...(driverProfile || developerProfile), fullName: upName || 'Unknown' } : null,

        resume: resume
          ? {
              id: resume.id,
              title: resume.title,
              filename: resume.filename,
              ipfsHash: resume.ipfs_hash,
              storagePath: resume.storage_path ?? null,
              documentUrl: await resolveResumeDocumentSignedUrl(resume),
              verificationStatus: resume.verification_status,
              blockchainTxHash: resume.blockchain_tx_hash ?? null,
              structuredData: resume.structured_data,
              createdAt: resume.created_at,
            }
          : null,

        driverApplication: driverApplication
          ? {
              id: driverApplication.id,
              status: driverApplication.verification_status,
              isComplete: driverApplication.is_complete,
              applicationType: parseApplicationType(driverApplication.application_type),
              createdAt: driverApplication.created_at,
              blockchainTxHash: driverApplication.blockchain_tx_hash ?? null,
            }
          : null,

        mvr: mvrData
          ? {
              orderId: mvrData.order.id,
              orderStatus: mvrData.order.status,
              licenseState: mvrData.order.dl_state,
              orderedAt: mvrData.order.created_at,
              completedAt: mvrData.order.completed_at,
              wasOrderedByEmployer: mvrData.wasOrderedByEmployer,
              results: mvrData.results
                ? {
                    licenseStatus: mvrData.results.license_status,
                    licenseClass: mvrData.results.license_class,
                    totalPoints: mvrData.results.total_points,
                    violationCount: mvrData.results.violation_count,
                    accidentCount: mvrData.results.accident_count,
                  }
                : null,
            }
          : null,

        workHistory: driverProfile?.employment_history || developerProfile?.employment_history || [],
        verifications: (verifications || []).map(v => ({
          id: v.id,
          employer: v.previous_employer_name,
          position: v.claimed_position,
          startDate: v.claimed_start_date,
          endDate: v.claimed_end_date,
          status: v.status,
          verifiedAt: v.verified_at,
        })),

        completenessScore: careerCard.completeness_score,
        workHistoryCount: careerCard.work_history_count,
        verifiedJobsCount: careerCard.verified_jobs_count,

        hasProfile: careerCard.has_profile,
        hasResume: careerCard.has_resume,
        hasDriverApp: careerCard.has_driver_app,
        hasMvr: careerCard.has_mvr,
        hasWorkHistory: careerCard.has_work_history,

        // No employer context for self-view
        pendingRequests: [],
        existingApplication: null,
        hasBgcheckConsent: false,
        bgcheckConsentSignedAt: null,
      },
    })
  } catch (error) {
    console.error('[DRIVER CAREER CARD] Unexpected error:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}
