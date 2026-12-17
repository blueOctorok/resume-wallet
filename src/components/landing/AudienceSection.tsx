'use client'

/**
 * Two sides, one file — the first thing under the hero.
 *
 * One card per side, same anatomy, so a driver and an employer each find
 * their own column and their own way in. The small mock at the bottom of
 * each card is the same moment seen from both ends: the driver hits Easy
 * apply, the employer gets an applicant with the application already done.
 *
 * Nothing here is called verified — these are things each side does, not
 * screener facts.
 */

import type { ReactNode } from 'react'
import {
  ArrowRight,
  Briefcase,
  Building2,
  Check,
  ClipboardList,
  FileSignature,
  FileText,
  Search,
  Send,
  Truck,
  type LucideIcon,
} from 'lucide-react'
import { cn } from '@/lib/utils'
import {
  GOLD_CTA,
  headingText,
  mutedText,
  paperBand,
  LandingContainer,
  SectionHeader,
  type AccountSide,
} from './landing-shared'

interface Feature {
  icon: LucideIcon
  title: string
  body: string
}

const DRIVER_FEATURES: Feature[] = [
  {
    icon: ClipboardList,
    title: 'One DOT application',
    body: 'The federal driver application, Forms 1 through 3. Type it once and it works for every company.',
  },
  {
    icon: FileText,
    title: 'A resume in the background',
    body: 'Your truck driver resume builds from the application. Download the PDF when you need it.',
  },
  {
    icon: Send,
    title: 'Easy apply',
    body: 'Apply to jobs posted on Provven with the file you already finished. No new forms.',
  },
]

const EMPLOYER_FEATURES: Feature[] = [
  {
    icon: Briefcase,
    title: 'Jobs that fill with finished applications',
    body: 'Drivers Easy apply to openings on Provven with the DOT application already done. Job posting is set up with your team during onboarding.',
  },
  {
    icon: Search,
    title: 'Find drivers',
    body: 'Search drivers once Provven approves your company. Invite them, message them, or ask for their file.',
  },
  {
    icon: FileSignature,
    title: 'Screen when you are serious',
    body: 'Request screening consent, then order an MVR or PSP through a licensed screener.',
  },
]

/** One end of the same application: a title line, a sub line, and what happened to the file. */
function ApplyMock({
  lead,
  title,
  sub,
  fileNote,
  action,
}: {
  lead: ReactNode
  title: string
  sub: string
  fileNote: string
  action: string
}) {
  return (
    <div className='rounded-xl bg-[#f3f4f5] px-4 py-3'>
      <div className='flex items-center gap-3'>
        {lead}
        <div className='min-w-0 flex-1'>
          <p className='truncate text-[13px] font-semibold text-[#173150]'>{title}</p>
          <p className='truncate text-[11px] text-ironside'>{sub}</p>
        </div>
        {/* Decorative — the real button lives in the app, not on the marketing page. */}
        <span
          aria-hidden
          className='shrink-0 rounded-lg bg-[#173150] px-3 py-1.5 text-[11px] font-semibold text-white'
        >
          {action}
        </span>
      </div>
      <p className='mt-2.5 flex items-center gap-1.5 border-t border-ironside/20 pt-2.5 font-mono text-[9px] font-semibold uppercase tracking-wider text-[#f15a2b]'>
        <Check className='h-3 w-3 shrink-0' aria-hidden />
        {fileNote}
      </p>
    </div>
  )
}

interface SideCardProps {
  isDark: boolean
  icon: LucideIcon
  eyebrow: string
  /** What the account costs or needs, under the eyebrow */
  accountNote: string
  title: string
  features: Feature[]
  mock: ReactNode
  cta: string
  onCta: () => void
  linkLabel: string
  onLink: () => void
  /** Who gets in, in one line */
  finePrint: string
  delayMs: number
}

function SideCard({
  isDark,
  icon: Icon,
  eyebrow,
  accountNote,
  title,
  features,
  mock,
  cta,
  onCta,
  linkLabel,
  onLink,
  finePrint,
  delayMs,
}: SideCardProps) {
  return (
    <div
      className={cn(
        'reveal-item flex flex-col rounded-2xl border p-6 sm:p-8',
        isDark ? 'border-white/10 bg-white/[0.04]' : 'border-stone-200 bg-white shadow-sm',
      )}
      style={{ transitionDelay: `${delayMs}ms` }}
    >
      <div className='flex items-center gap-3'>
        <span className='flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#f15a2b]/10 text-[#f15a2b] ring-1 ring-[#f15a2b]/25'>
          <Icon className='h-5 w-5' aria-hidden />
        </span>
        <div className='min-w-0'>
          <p className='text-[11px] font-semibold uppercase tracking-[0.2em] text-[#f15a2b]'>{eyebrow}</p>
          <p className='mt-1 font-mono text-[10px] font-semibold uppercase tracking-wider text-ironside'>
            {accountNote}
          </p>
        </div>
      </div>

      <h3 className={cn('mt-5 font-display text-2xl font-medium leading-tight tracking-tight', headingText(isDark))}>
        {title}
      </h3>

      <ul className='mt-6 space-y-4'>
        {features.map(({ icon: FeatureIcon, title: featureTitle, body }) => (
          <li key={featureTitle} className='flex gap-3'>
            <FeatureIcon className='mt-0.5 h-4 w-4 shrink-0 text-[#f15a2b]' aria-hidden />
            <div>
              <p className={cn('text-[15px] font-semibold', headingText(isDark))}>{featureTitle}</p>
              <p className={cn('mt-0.5 text-sm leading-relaxed', mutedText(isDark))}>{body}</p>
            </div>
          </li>
        ))}
      </ul>

      {/* mt-auto pins the mock + CTA to the bottom so the two cards line up even when one side's copy runs longer. */}
      <div className='mt-auto pt-7'>
        {mock}
        <div className='mt-6 flex flex-wrap items-center gap-x-5 gap-y-3'>
          <button
            type='button'
            onClick={onCta}
            className={cn(
              'group inline-flex items-center justify-center gap-2 rounded-xl px-6 py-3 text-[15px] font-semibold transition-all duration-200',
              GOLD_CTA,
            )}
          >
            {cta}
            <ArrowRight className='h-4 w-4 transition-transform group-hover:translate-x-1' />
          </button>
          <button
            type='button'
            onClick={onLink}
            className='text-sm font-medium text-[#f15a2b] underline decoration-[#f15a2b]/50 underline-offset-4 transition-colors hover:decoration-[#f15a2b]'
          >
            {linkLabel}
          </button>
        </div>
        <p className={cn('mt-4 text-xs leading-relaxed', mutedText(isDark))}>{finePrint}</p>
      </div>
    </div>
  )
}

interface AudienceSectionProps {
  isDark: boolean
  /** Straight to sign-in for that side — the side is already chosen here */
  onLogIn: (side: AccountSide) => void
  onBrowseJobs: () => void
  onFindDrivers: () => void
}

export default function AudienceSection({ isDark, onLogIn, onBrowseJobs, onFindDrivers }: AudienceSectionProps) {
  return (
    <section className={cn('py-20 sm:py-28', paperBand(isDark, true))}>
      <LandingContainer>
        <SectionHeader
          eyebrow='Two sides, one file'
          title={
            <>
              Built for drivers.
              <br />
              Built for the companies hiring them.
            </>
          }
          lede='Most hiring tools pick a side. Provven has a door for each. Drivers keep the application, employers hire from it, and both work from the same file.'
          isDark={isDark}
          align='center'
        />

        <div className='mt-14 grid gap-6 lg:grid-cols-2' data-reveal>
          <SideCard
            isDark={isDark}
            icon={Truck}
            eyebrow='For drivers'
            accountNote='Free account'
            title='Fill it out once. Apply with it.'
            features={DRIVER_FEATURES}
            mock={
              <ApplyMock
                lead={<Briefcase className='h-5 w-5 shrink-0 text-[#173150]' aria-hidden />}
                title='CDL-A Regional Driver'
                sub='Pace Drivers · Raccoon City'
                fileNote='DOT application attached'
                action='Easy apply'
              />
            }
            cta='Start my application'
            onCta={() => onLogIn('driver')}
            linkLabel='Browse jobs first'
            onLink={onBrowseJobs}
            finePrint='Free for drivers. You can take yourself out of employer search at any time.'
            delayMs={0}
          />
          <SideCard
            isDark={isDark}
            icon={Building2}
            eyebrow='For employers & agencies'
            accountNote='Company account'
            title='Post the job. Open the finished file.'
            features={EMPLOYER_FEATURES}
            mock={
              <ApplyMock
                lead={
                  <span className='flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#173150] text-[11px] font-bold text-white'>
                    BB
                  </span>
                }
                title='Barry Burton applied'
                sub='CDL-A Regional Driver'
                fileNote='DOT application on file'
                action='Open file'
              />
            }
            cta='Get employer access'
            onCta={onFindDrivers}
            linkLabel='Already on Provven? Log in'
            onLink={() => onLogIn('employer')}
            finePrint='Company email only. Provven approves each company before driver search opens.'
            delayMs={140}
          />
        </div>
      </LandingContainer>
    </section>
  )
}
