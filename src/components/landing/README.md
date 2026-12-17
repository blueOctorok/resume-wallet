# Provven marketing landing page

Signed-out visitors land here (wired through `DriverShell` → `LandingPage`). Replaced the old `src/components/HomePage.tsx` (2026-08-06).

## Structure

One section = one job. `LandingPage.tsx` is composition only.

The page is for two audiences, drivers and employers, and says so before the first scroll. The DOT application still leads. The resume and Easy apply are driver features in the both-sides section. Selective disclosure sits after “verify when they ask.”

Order: Hero → Two sides → Why it exists → How it works → Fill it once → Verify & disclose → Employers → Trust → Final CTA.

| File | Job |
|---|---|
| `LandingPage.tsx` | Composition, scroll-reveal hook, motion CSS (respects `prefers-reduced-motion`). Owns the two modals (login chooser, employer access) |
| `HeroSection.tsx` | Brand + both-sides headline + CTAs + `DqFileCard` on a full-bleed ink plane |
| `DqFileCard.tsx` | Hero visual — the DQ file (application, license, consent, MVR) |
| `AudienceSection.tsx` | Two sides, one file — a card for drivers and a card for employers, each with its own way in |
| `LoginRoleModal.tsx` | “Log in or sign up” — driver or employer, then `/sign-in?as=…` |
| `ProblemSection.tsx` | Why the file exists — drivers retype it, employers cannot check a resume |
| `HowItWorksSection.tsx` | Fill → Post → Apply → Verify, each step tagged with who does it |
| `CareerCardSection.tsx` | For drivers: fill it once — application, license scan, history, other papers |
| `DisclosureSection.tsx` | Verify when asked, then selective disclosure (`DisclosureCard` toggle) |
| `DisclosureCard.tsx` | Employer view ↔ vault — screener facts only carry the verified tag |
| `EmployersSection.tsx` | `#employers` anchor — receive the DQ file, ask for consent / MVR |
| `TrustSection.tsx` | Midnight / ZK narrative (present-continuous claims only) |
| `FinalCtaSection.tsx` | Closing CTA — repeats the hero, not “build a card” |
| `landing-shared.tsx` | `InkBand`, `SectionHeader`, `LandingContainer`, `AudienceDoorButton`, palette helpers |

## The three ways in

- **Log in or sign up** opens `LoginRoleModal`. Sign-in is one door and the server picks the hub from the account. The chooser exists because a new company must use the access form: a brand-new email that signs in becomes a driver account.
- **Browse jobs** opens guest Guided Mode. No account.
- **Find drivers** opens `EmployerAccessModal` (work email, terms, Provven approval). It never lists drivers to a guest. Do not add an anonymous or blurred driver list to this page.

**Ink bands** (hero, disclosure, trust) are deliberately theme-independent — always the deep-ink plane, in light and dark themes. Everything else is theme-aware via `isDark`.

## Palette (Blue Star preview, 2026-08-18)

Site-wide brand (Tailwind `teal-*` remaps to Hot Embers).

- **Ink bands** are Midnight Blue (`#173150`).
- **Light sections** sit on cool paper (`#f3f4f5`). Ironside `#939598` is captions, hints, and borders (`text-ironside`). Ledes stay `#5c6166` for contrast.
- **Accent: Hot Embers `#f15a2b` only.** Same hex on navy and paper. No homemade ember tints.
- **Secondary:** Denim `#00608b`, Dark Amber `#F28A0F`, Retro Teal `#3F8A8C`.
- Redaction bars stay **neutral slate**.

## Brand marks

- **`ProvvenWordmark`** — Blue Star shield + `PROVVEN` (Montserrat bold). Hero, nav, sign-in, footer.
- **`ProvvenMark`** — shield alone. Embers on navy, Midnight Blue on paper. Favicon + `public/brand/`. Spec: `docs/BRAND.md`.
- **`SealDivider`** — hairline + ember diamond.

## Fonts

- **Montserrat** — body, lockup, and headlines (`font-display` → `--font-montserrat`).
- Monospace (`font-mono`) — "technical proof" moments: sharing strip, verified tags, the `prove(cdl_class)` line.

## Language guardrails (do not loosen)

- Verification language only on third-party / issuer-backed facts — never self-reported data (DOT answers, resume, license scan, uploaded papers).
- Midnight / ZK narrated present-continuous ("built on Midnight", "designed for selective disclosure") — no per-fact "proven on-chain right now" claims until Phase 3 proofs are live.
- No wallet / token / seed-phrase language anywhere.
- Do not advertise medical-card photo upload (still coming soon in the product).
- Do not tell employers they can post jobs the day they sign up. A self-serve company gets a carrier account (find drivers, outreach, messages). Job posting is the agency tier, turned on by an admin.
