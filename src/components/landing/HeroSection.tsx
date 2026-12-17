'use client'

/**
 * Hero — one composition: brand, headline, one supporting line, CTA group,
 * and the DQ file as the dominant visual on a full-bleed ink plane.
 *
 * Both sides are named before the first scroll: the lockup rule, the H1, and
 * the buttons each say driver and employer. The DOT application still leads.
 *
 * "Find drivers" opens the company access form. A guest never sees a driver.
 *
 * Entrance animation is pure CSS (`lp-rise` classes defined in LandingPage)
 * with staggered delays; `motion-reduce` disables it entirely.
 */

import { ArrowRight, Building2, Search } from 'lucide-react'
import Button from '@/components/ui/Button'
import ProvvenWordmark from '@/components/ui/ProvvenWordmark'
import { cn } from '@/lib/utils'
import { SITE_SEO } from '@/lib/site-seo'
import DqFileCard from './DqFileCard'
import { AudienceDoorButton, GOLD_CTA, InkBand, LandingContainer } from './landing-shared'

interface HeroSectionProps {
  /** Opens the driver / employer chooser */
  onLogIn: () => void
  /** Guest job board — no account needed */
  onBrowseJobs: () => void
  /** Company access form */
  onFindDrivers: () => void
}

export default function HeroSection({ onLogIn, onBrowseJobs, onFindDrivers }: HeroSectionProps) {
  return (
    <InkBand className='border-b border-white/[0.06]'>
      <LandingContainer className='pb-20 pt-14 sm:pb-28 sm:pt-20 lg:pt-24'>
        {/*
          Side-by-side only at xl (1280+). `lg` is 1024 — iPad Pro portrait —
          and the lockup is viewport-sized (`11vw`) so it overflowed under the card.
        */}
        <div className='grid items-center gap-14 xl:grid-cols-[minmax(0,1.05fr)_minmax(0,0.95fr)] xl:gap-16'>
          <div className='min-w-0 text-center xl:text-left'>
            <div className='lp-rise' style={{ animationDelay: '0ms' }}>
              <p className='max-w-full overflow-hidden text-[clamp(2.15rem,11vw,5.5rem)] leading-none [text-shadow:0_2px_24px_rgba(0,0,0,0.5)] xl:text-[clamp(2.5rem,4vw,3.75rem)]'>
                <ProvvenWordmark tone='ink' className='max-w-full tracking-[0.04em] sm:tracking-[0.08em]' />
              </p>
              <div className='mx-auto mt-3 flex max-w-xs items-center gap-3 xl:mx-0'>
                <span className='h-px flex-1 bg-gradient-to-r from-transparent via-[#f15a2b]/55 to-[#f15a2b]/55 xl:from-[#f15a2b]/55' />
                <p className='shrink-0 text-[10px] font-semibold uppercase tracking-[0.35em] text-[#f15a2b]'>
                  For drivers &amp; employers
                </p>
                <span className='h-px flex-1 bg-gradient-to-l from-transparent via-[#f15a2b]/55 to-[#f15a2b]/55' />
              </div>
            </div>

            {/* Must match SITE_SEO.headline — schema name and visible H1 stay in sync. */}
            <h1
              className='lp-rise mt-10 text-[1.65rem] font-semibold leading-[1.15] tracking-tight text-[#f4f1ea] sm:text-4xl xl:text-[2.75rem]'
              style={{ animationDelay: '120ms' }}
            >
              One DOT Application. Drivers Fill It Once.{' '}
              <em className='font-semibold not-italic text-[#f15a2b]'>Employers Hire From It.</em>
            </h1>

            <p
              className='lp-rise mx-auto mt-6 max-w-xl text-base leading-relaxed text-slate-400 sm:text-lg xl:mx-0'
              style={{ animationDelay: '220ms' }}
            >
              {SITE_SEO.intro}
            </p>
            <p
              className='lp-rise mx-auto mt-3 max-w-xl text-sm leading-relaxed text-ironside xl:mx-0'
              style={{ animationDelay: '260ms' }}
            >
              {SITE_SEO.resumeNote}
            </p>

            <div
              className='lp-rise mt-9 flex flex-col items-stretch justify-center gap-3 sm:flex-row xl:justify-start'
              style={{ animationDelay: '320ms' }}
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
                <AudienceDoorButton audience='Drivers' label='Browse jobs' icon={Search} onClick={onBrowseJobs} onInk />
                <AudienceDoorButton audience='Employers' label='Find drivers' icon={Building2} onClick={onFindDrivers} onInk />
              </div>
            </div>

            <p
              className='lp-rise mt-6 font-mono text-[10px] uppercase leading-relaxed tracking-[0.18em] text-ironside'
              style={{ animationDelay: '420ms' }}
            >
              free for drivers · driver search is for approved companies only · no wallet
            </p>
          </div>

          <div className='lp-rise relative flex min-w-0 justify-center xl:justify-end' style={{ animationDelay: '260ms' }}>
            <DqFileCard />
          </div>
        </div>
      </LandingContainer>
    </InkBand>
  )
}
