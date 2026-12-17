import { afterEach, describe, expect, it, vi } from 'vitest'
import { checkFmcsaDotNumber, normalizeDotNumber } from '@/lib/fmcsa-carriers'

describe('normalizeDotNumber', () => {
  it('keeps the digits from however it was typed', () => {
    expect(normalizeDotNumber('1234567')).toBe('1234567')
    expect(normalizeDotNumber('USDOT 1234567')).toBe('1234567')
    expect(normalizeDotNumber('DOT# 123-4567')).toBe('1234567')
  })

  it('rejects text with no digits and numbers too long to be a DOT number', () => {
    expect(normalizeDotNumber('none')).toBeNull()
    expect(normalizeDotNumber('555-123-4567')).toBeNull()
  })
})

describe('checkFmcsaDotNumber', () => {
  afterEach(() => {
    vi.unstubAllEnvs()
    vi.unstubAllGlobals()
  })

  const stubFmcsa = (status: number, body: unknown) => {
    vi.stubEnv('FMCSA_WEBKEY', 'test-key')
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(body), { status })))
  }

  it('is unavailable, not "not found", when there is no key', async () => {
    vi.stubEnv('FMCSA_WEBKEY', '')
    expect(await checkFmcsaDotNumber('44110')).toEqual({ status: 'unavailable' })
  })

  it('returns the carrier record', async () => {
    stubFmcsa(200, {
      content: {
        carrier: {
          legalName: 'GREYHOUND LINES INC ',
          dbaName: null,
          allowedToOperate: 'Y',
          phyStreet: '350 N ST PAUL ST',
          phyCity: 'DALLAS',
          phyState: 'TX',
          phyZipcode: '75201',
          telephone: '(214) 849-8000',
        },
      },
    })
    expect(await checkFmcsaDotNumber('44110')).toEqual({
      status: 'found',
      legalName: 'GREYHOUND LINES INC',
      dbaName: null,
      address: '350 N ST PAUL ST · DALLAS, TX · 75201',
      phone: '(214) 849-8000',
      allowedToOperate: true,
    })
  })

  it('reads the operating flag under the spelling in FMCSA’s docs too', async () => {
    stubFmcsa(200, { content: { carrier: { legalName: 'Shut Down LLC', allowToOperate: 'N' } } })
    expect(await checkFmcsaDotNumber('1')).toMatchObject({ allowedToOperate: false })
  })

  it('says not found when FMCSA has no such carrier', async () => {
    stubFmcsa(200, { content: null })
    expect(await checkFmcsaDotNumber('99999999')).toEqual({ status: 'not_found' })
  })

  it('is unavailable when FMCSA errors', async () => {
    stubFmcsa(500, {})
    expect(await checkFmcsaDotNumber('44110')).toEqual({ status: 'unavailable' })
  })
})
