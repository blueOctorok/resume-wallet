'use client'

/**
 * Provven marketing landing page — composition only.
 *
 * Story: Hero (both sides named) → Two sides, one file → Why it exists →
 * How it works → Fill it once (drivers) → Verify & disclose → Employers →
 * Trust → Final CTA. Each section owns one job; see README.md.
 */

import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import ProvvenWordmark from '@/components/ui/ProvvenWordmark'
import EmployerAccessModal from '@/components/employer/EmployerAccessModal'
import { SITE_LEGAL } from '@/lib/site-legal'
import { SITE_SEO } from '@/lib/site-seo'
import { LandingContainer, SealDivider, mutedText, type AccountSide } from './landing-shared'
import HeroSection from './HeroSection'
import AudienceSection from './AudienceSection'
import CareerCardSection from './CareerCardSection'
import ProblemSection from './ProblemSection'
import HowItWorksSection from './HowItWorksSection'
import DisclosureSection from './DisclosureSection'
import EmployersSection from './EmployersSection'
import TrustSection from './TrustSection'
import FinalCtaSection from './FinalCtaSection'
import LoginRoleModal from './LoginRoleModal'

interface LandingPageProps {
  /** /sign-in for the side the visitor picked. The hub is still decided by the account after auth. */
  onLogIn: (side: AccountSide) => void
  /** Guest: open public Guided Mode (no account required to browse) */
  onBrowseJobs: () => void
}

/** The two modals this page can open. Only one at a time. */
type OpenDoor = 'login' | 'employer-access' | null

/**
 * Scroll-reveal: containers marked `data-reveal` get a `revealed` class when
 * they enter the viewport; children with `.reveal-item` transition in
 * (staggered via inline transition-delay). Reduced motion shows instantly.
 */
function useScrollReveal() {
  const containerRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const container = containerRef.current
    if (!container) return

    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add('revealed')
            observer.unobserve(entry.target)
          }
        })
      },
      { threshold: 0.15 },
    )

    container.querySelectorAll('[data-reveal]').forEach((el) => observer.observe(el))
    return () => observer.disconnect()
  }, [])

  return containerRef
}

export default function LandingPage({ onLogIn, onBrowseJobs }: LandingPageProps) {
  // Marketing page is a brand object, same as InkBand — always navy / paper.
  // Following app theme made paper bands midnight (`#152a42`) on iPhones that
  // already use dark mode in the hub, so the whole homepage read as one slab.
  const isDark = false
  const revealRef = useScrollReveal()

  // Local on purpose: the modals render here and the sections only get
  // callbacks. Nothing outside the landing page reads which one is open.
  const [openDoor, setOpenDoor] = useState<OpenDoor>(null)
  const openLogIn = () => setOpenDoor('login')
  // "Find drivers" is the company access form, never a list of drivers.
  const openEmployerAccess = () => setOpenDoor('employer-access')
  const closeDoor = () => setOpenDoor(null)

  return (
    <div ref={revealRef} className='relative z-10 isolate bg-[#f3f4f5]'>
      <HeroSection onLogIn={openLogIn} onBrowseJobs={onBrowseJobs} onFindDrivers={openEmployerAccess} />
      <AudienceSection
        isDark={isDark}
        onLogIn={onLogIn}
        onBrowseJobs={onBrowseJobs}
        onFindDrivers={openEmployerAccess}
      />
      <ProblemSection isDark={isDark} />
      <HowItWorksSection isDark={isDark} />
      <CareerCardSection isDark={isDark} />
      <DisclosureSection />
      <EmployersSection isDark={isDark} onLogIn={() => onLogIn('employer')} onFindDrivers={openEmployerAccess} />
      <TrustSection />
      <FinalCtaSection
        isDark={isDark}
        onLogIn={openLogIn}
        onBrowseJobs={onBrowseJobs}
        onFindDrivers={openEmployerAccess}
      />

      {openDoor === 'login' && (
        <LoginRoleModal onClose={closeDoor} onLogIn={onLogIn} onEmployerAccess={openEmployerAccess} />
      )}
      {openDoor === 'employer-access' && <EmployerAccessModal onClose={closeDoor} />}

      {/* Footer — the page closes on the seal */}
      <footer className='pb-10'>
        <LandingContainer>
          <SealDivider isDark={isDark} className='mb-6' />
          <p className={`mx-auto mb-6 max-w-2xl text-sm leading-relaxed ${mutedText(isDark)}`}>
            {SITE_SEO.footerSummary}
          </p>
          <div className='flex flex-col items-center gap-2 text-center'>
            <p className='text-lg'>
              <ProvvenWordmark tone='auto' isDark={isDark} />
            </p>
            <nav className={`flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-xs ${mutedText(isDark)}`}>
              <Link href='/privacy' className='underline-offset-2 hover:underline'>
                Privacy Policy
              </Link>
              <Link href='/terms' className='underline-offset-2 hover:underline'>
                Terms of Service
              </Link>
              <a
                href={`mailto:${SITE_LEGAL.contactEmail}`}
                className='underline-offset-2 hover:underline'
              >
                {SITE_LEGAL.contactEmail}
              </a>
            </nav>
            <p className={`text-[11px] ${mutedText(isDark)}`}>
              © {new Date().getFullYear()} Provven · One DOT application for drivers and employers · Built on Midnight
            </p>
            {SITE_LEGAL.mailingAddress ? (
              <p className={`text-[11px] ${mutedText(isDark)}`}>{SITE_LEGAL.mailingAddress}</p>
            ) : null}
          </div>
        </LandingContainer>
      </footer>

      {/* Motion: hero entrance + scroll reveals. Both honor prefers-reduced-motion. */}
      <style jsx global>{`
        @keyframes lpRise {
          from {
            opacity: 0;
            transform: translateY(28px);
          }
          to {
            opacity: 1;
            transform: translateY(0);
          }
        }
        .lp-rise {
          animation: lpRise 0.85s cubic-bezier(0.2, 0.7, 0.3, 1) both;
        }
        @keyframes lpFactIn {
          from {
            opacity: 0;
            transform: translateY(8px);
          }
          to {
            opacity: 1;
            transform: none;
          }
        }
        .lp-fact-in {
          animation: lpFactIn 0.5s cubic-bezier(0.2, 0.7, 0.3, 1) both;
        }
        @keyframes lpStamp {
          from {
            opacity: 0;
            transform: scale(0.55);
          }
          to {
            opacity: 1;
            transform: none;
          }
        }
        .lp-stamp {
          animation: lpStamp 0.35s cubic-bezier(0.2, 0.7, 0.3, 1) both;
        }
        @keyframes lpRedact {
          0%,
          100% {
            filter: brightness(1);
          }
          50% {
            filter: brightness(0.82);
          }
        }
        .lp-redact-bar {
          animation: lpRedact 2.2s ease-in-out infinite;
        }
        @keyframes lpSeamPulse {
          0%,
          100% {
            opacity: 1;
          }
          40% {
            opacity: 0.45;
          }
        }
        .lp-seam-pulse {
          animation: lpSeamPulse 0.7s ease;
        }
        .reveal-item {
          opacity: 0;
          transform: translateY(24px);
          transition:
            opacity 0.7s ease,
            transform 0.7s ease;
        }
        .revealed .reveal-item,
        .reveal-item.revealed {
          opacity: 1;
          transform: translateY(0);
        }
        @media (prefers-reduced-motion: reduce) {
          .lp-rise {
            animation: none;
          }
          .lp-fact-in,
          .lp-stamp,
          .lp-redact-bar,
          .lp-seam-pulse {
            animation: none;
          }
          .reveal-item {
            opacity: 1;
            transform: none;
            transition: none;
          }
        }
      `}</style>
    </div>
  )
}
