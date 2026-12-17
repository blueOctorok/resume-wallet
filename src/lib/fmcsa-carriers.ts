/**
 * FMCSA QCMobile — the free federal registry of motor carriers.
 *
 * Two callers share this file:
 *   - EV contact research searches by carrier NAME (evr-contact-research.ts).
 *   - Company approval looks up one carrier by USDOT NUMBER (below).
 *
 * Env: FMCSA_WEBKEY (https://mobile.fmcsa.dot.gov/QCDevsite)
 */

export const FMCSA_BASE = 'https://mobile.fmcsa.dot.gov/qc/services'

/** Shape of one carrier object inside QCMobile's `content` payload (fields we use). */
export interface QcCarrier {
  dotNumber?: number | string
  legalName?: string | null
  dbaName?: string | null
  telephone?: string | null
  phyStreet?: string | null
  phyCity?: string | null
  phyState?: string | null
  phyZipcode?: string | null
  // FMCSA's published field list spells this `allowToOperate`, but its JSON
  // is widely reported as `allowedToOperate`. Read whichever one arrives.
  allowedToOperate?: string | null
  allowToOperate?: string | null
}

/** QCMobile wraps results as `{ content: [{ carrier }] }` for searches and `{ content: { carrier } }` for a single DOT. */
export function extractCarriers(payload: unknown): QcCarrier[] {
  const content = (payload as { content?: unknown })?.content
  const items = Array.isArray(content) ? content : content ? [content] : []
  return items
    .map((item) => (item as { carrier?: QcCarrier })?.carrier ?? (item as QcCarrier))
    .filter((c): c is QcCarrier => Boolean(c && typeof c === 'object'))
}

/** "123 Main St · Columbus, OH · 43215", or null when FMCSA lists no address. */
export function formatCarrierAddress(c: QcCarrier): string | null {
  const parts = [c.phyStreet, [c.phyCity, c.phyState].filter(Boolean).join(', '), c.phyZipcode]
    .map((p) => (p ?? '').toString().trim())
    .filter(Boolean)
  return parts.length ? parts.join(' · ') : null
}

/** "USDOT 1234567" or "DOT# 123-4567" → "1234567". Null when it can't be a DOT number. */
export function normalizeDotNumber(input: string): string | null {
  const digits = input.replace(/\D/g, '')
  return digits.length >= 1 && digits.length <= 8 ? digits : null
}

/**
 * What FMCSA says about a USDOT number. Three outcomes on purpose: "no such
 * carrier" is a red flag, while "could not check" (no key, FMCSA down) says
 * nothing about the company. A single nullable result would blur the two.
 */
export type FmcsaDotCheck =
  | {
      status: 'found'
      legalName: string
      dbaName: string | null
      address: string | null
      phone: string | null
      /** null when FMCSA did not say either way. */
      allowedToOperate: boolean | null
    }
  | { status: 'not_found' }
  | { status: 'unavailable' }

export async function checkFmcsaDotNumber(dotNumber: string): Promise<FmcsaDotCheck> {
  const webKey = process.env.FMCSA_WEBKEY
  if (!webKey) return { status: 'unavailable' }

  try {
    const res = await fetch(
      `${FMCSA_BASE}/carriers/${encodeURIComponent(dotNumber)}?webKey=${encodeURIComponent(webKey)}`,
      {
        headers: { Accept: 'application/json' },
        signal: AbortSignal.timeout(5000),
        // The admin list refetches on every search keystroke. An hour of cache
        // keeps that from hitting FMCSA each time.
        next: { revalidate: 3600 },
      },
    )
    if (res.status === 404) return { status: 'not_found' }
    if (!res.ok) {
      console.warn('[FMCSA] DOT lookup failed:', res.status)
      return { status: 'unavailable' }
    }

    const carrier = extractCarriers(await res.json())[0]
    const legalName = carrier?.legalName?.trim()
    if (!carrier || !legalName) return { status: 'not_found' }

    const flag = carrier.allowedToOperate ?? carrier.allowToOperate
    return {
      status: 'found',
      legalName,
      dbaName: carrier.dbaName?.trim() || null,
      address: formatCarrierAddress(carrier),
      phone: carrier.telephone?.trim() || null,
      allowedToOperate: flag === 'Y' ? true : flag === 'N' ? false : null,
    }
  } catch (err) {
    console.warn('[FMCSA] DOT lookup error:', err instanceof Error ? err.message : err)
    return { status: 'unavailable' }
  }
}
