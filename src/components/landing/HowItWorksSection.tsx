'use client'

/**
 * How it works — the loop between the two sides, in the order it happens.
 * Each step says who does it, so a driver and an employer can both find
 * their part. No “start with a resume” step.
 */

import { cn } from '@/lib/utils'
import { headingText, mutedText, paperBand, LandingContainer, SectionHeader } from './landing-shared'

const STEPS = [
  {
    n: '01',
    who: 'Driver',
    title: 'Fill',
    body: 'Complete the DOT application once — work history, license fields, education, and references. Free. The resume builds from it.',
  },
  {
    n: '02',
    who: 'Employer',
    title: 'Post',
    body: 'A hiring company lists its openings on Provven, or invites a driver it is already talking to.',
  },
  {
    n: '03',
    who: 'Both',
    title: 'Apply',
    body: 'The driver hits Easy apply. The employer opens the same finished file. Nobody retypes it.',
  },
  {
    n: '04',
    who: 'When asked',
    title: 'Verify',
    body: 'The driver signs screening consent and a licensed screener pulls the MVR or PSP. Those facts carry the badge. Typed answers stay labeled as the driver’s.',
  },
] as const

export default function HowItWorksSection({ isDark }: { isDark: boolean }) {
  return (
    <section className={cn('py-20 sm:py-28', paperBand(isDark))}>
      <LandingContainer>
        <SectionHeader
          eyebrow='How it works'
          title='Four moves. One file.'
          isDark={isDark}
          align='center'
        />

        <div className='mt-14 grid gap-12 sm:grid-cols-2 sm:gap-x-8 lg:grid-cols-4' data-reveal>
          {STEPS.map((step, i) => (
            <div key={step.n} className='reveal-item' style={{ transitionDelay: `${i * 140}ms` }}>
              <p
                className={cn(
                  'font-display text-6xl font-light leading-none tracking-tight sm:text-7xl',
                  'text-[#f15a2b]/25',
                )}
                aria-hidden
              >
                {step.n}
              </p>
              <div className={cn('mt-4 h-px w-12', isDark ? 'bg-[#f15a2b]/45' : 'bg-[#f15a2b]/40')} />
              <p className='mt-4 font-mono text-[10px] font-semibold uppercase tracking-[0.2em] text-[#f15a2b]'>
                {step.who}
              </p>
              <h3 className={cn('mt-1.5 font-display text-2xl font-medium tracking-tight', headingText(isDark))}>
                {step.title}
              </h3>
              <p className={cn('mt-3 text-sm leading-relaxed sm:text-[15px]', mutedText(isDark))}>{step.body}</p>
            </div>
          ))}
        </div>
      </LandingContainer>
    </section>
  )
}
