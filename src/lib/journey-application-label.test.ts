import { describe, expect, it } from 'vitest'
import { calculateBlockJourney, type BlockProgressData } from '@/lib/journey-progress'

const progress = (dotApplicationType: BlockProgressData['dotApplicationType']): BlockProgressData => ({
  isWalletConnected: true,
  profileCompleteness: 0,
  identityProfile: null,
  hasResume: false,
  hasDriverResume: false,
  hasDeveloperResume: false,
  hasGeneralResume: false,
  resumeCount: 0,
  dotAppComplete: false,
  dotAppVerified: false,
  dotAppInProgress: true,
  dotApplicationType,
  mvrComplete: false,
  hasMvrOrder: false,
  pspComplete: false,
  hasPspOrder: false,
  hasAppliedToJobs: false,
  jobApplicationCount: 0,
  hasPortfolioUrl: false,
  hasPortfolioProjects: false,
  portfolioProjectCount: 0,
  hasConnectedGithub: false,
})

function applicationStep(type: BlockProgressData['dotApplicationType']) {
  return calculateBlockJourney(['driver-dot-application'], progress(type)).steps.find(
    (step) => step.id === 'driver-dot-application',
  )
}

describe('application journey step', () => {
  it('keeps the DOT name until the driver picks non-DOT', () => {
    expect(applicationStep(null)?.label).toBe('DOT Application')
    expect(applicationStep('dot')?.label).toBe('DOT Application')
  })

  it('names a non-DOT application and does not call it the DOT application', () => {
    const step = applicationStep('non_dot')
    expect(step?.label).toBe('Non-DOT application')
    expect(step?.description).not.toMatch(/federal|391/)
    expect(step?.action?.label).toBe('Continue application')
  })
})
