'use client'

/**
 * Final CTA — repeats the hero promise and the same three ways in.
 */

import { ArrowRight, Building2, Search } from 'lucide-react'
import Button from '@/components/ui/Button'
import ProvvenWordmark from '@/components/ui/ProvvenWordmark'
import { cn } from '@/lib/utils'
import {
  AudienceDoorButton,
  GOLD_CTA,
  headingText,
  mutedText,
  paperBand,
  LandingContainer,
  SealDivider,
} from './landing-shared'

interface FinalCtaSectionProps {
  isDark: boolean
  /** Opens the driver / employer chooser */
  onLogIn: () => void
  onBrowseJobs: () => void
  onFindDrivers: () => void
}

export default function FinalCtaSection({ isDark, onLogIn, onBrowseJobs, onFindDrivers }: FinalCtaSectionProps) {
  return (
    <section className={cn('py-24 sm:py-32', paperBand(isDark))}>
      <LandingContainer className='max-w-3xl text-center'>
        <div data-reveal>
          <SealDivider isDark={isDark} className='reveal-item mx-auto mb-6 max-w-xs' />
          <p className='reveal-item mb-4 text-2xl sm:text-3xl'>
            <ProvvenWordmark tone='auto' isDark={isDark} />
          </p>
          <h2
            className={cn(
              'reveal-item font-display text-4xl font-medium leading-[1.06] tracking-tight sm:text-5xl lg:text-6xl',
              headingText(isDark),
            )}
          >
            One DOT application.
            <br />
            Both sides of the hire.
          </h2>
          <p
            className={cn('reveal-item mx-auto mt-6 max-w-xl text-base leading-relaxed sm:text-lg', mutedText(isDark))}
            style={{ transitionDelay: '120ms' }}
          >
            Free for drivers. A company account for employers. The driver fills the file once and
            the employer hires from it.
          </p>

          <div
            className='reveal-item mt-9 flex flex-col items-stretch justify-center gap-3 sm:flex-row'
            style={{ transitionDelay: '220ms' }}
          >
            <Button
              variant='primary'
              size='lg'
              onClick={onLogIn}
              className={cn('group h-auto rounded-xl px-7 py-4 text-base', GOLD_CTA)}
            >
              Log in or sign up
              <ArrowRight className='h-5 w-5 transition-transform group-hover:translate-x-1' />
            </Button>
            <div className='grid grid-cols-2 gap-3'>
              <AudienceDoorButton audience='Drivers' label='Browse jobs' icon={Search} onClick={onBrowseJobs} />
              <AudienceDoorButton audience='Employers' label='Find drivers' icon={Building2} onClick={onFindDrivers} />
            </div>
          </div>

          <p
            className={cn('reveal-item mx-auto mt-10 max-w-lg text-[11px] leading-relaxed', mutedText(isDark), 'opacity-80')}
            style={{ transitionDelay: '320ms' }}
          >
            Provven partners with licensed consumer reporting agencies for screening data and
            acts as the candidate&rsquo;s agent — every share is authorized by the candidate,
            every time.
          </p>
        </div>
      </LandingContainer>
    </section>
  )
}
