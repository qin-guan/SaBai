import { describe, expect, it } from 'vitest'
import {
  buildNewRelicBrowserOptions,
  isAllowedNewRelicBeaconHost,
  NEW_RELIC_BEACON_PROXY_PATH,
  newRelicBeaconProxyTarget,
  resolveNewRelicBeaconHost,
} from '../../app/utils/newRelicBrowser'

describe('buildNewRelicBrowserOptions', () => {
  const complete = {
    accountId: '111',
    trustKey: '111',
    agentId: '222',
    licenseKey: 'NRJS-abc',
    applicationId: '333',
    beacon: 'bam.eu01.nr-data.net',
  }

  it('returns null when any required field is missing', () => {
    expect(buildNewRelicBrowserOptions(undefined, { pageHost: 'localhost:3300' })).toBeNull()
    expect(buildNewRelicBrowserOptions({}, { pageHost: 'localhost:3300' })).toBeNull()
    expect(
      buildNewRelicBrowserOptions({ ...complete, licenseKey: '' }, { pageHost: 'localhost:3300' }),
    ).toBeNull()
    expect(buildNewRelicBrowserOptions(complete)).toBeNull()
  })

  it('accepts all-digit ids that Nuxt runtime config has parsed into numbers', () => {
    const options = buildNewRelicBrowserOptions(
      { ...complete, accountId: 111, trustKey: 111, agentId: 222, applicationId: 333 },
      { pageHost: 'clinic.example.com' },
    )
    expect(options!.info.applicationID).toBe('333')
    expect(options!.loader_config).toMatchObject({ accountID: '111', trustKey: '111', agentID: '222' })
  })

  it('builds agent options with distributed tracing and a same-origin beacon proxy', () => {
    const options = buildNewRelicBrowserOptions(complete, { pageHost: 'clinic.example.com' })
    expect(options).not.toBeNull()
    expect(options!.init.distributed_tracing.enabled).toBe(true)
    expect(options!.init.distributed_tracing.cors_use_tracecontext_headers).toBe(true)
    expect(options!.init.proxy.beacon).toBe('clinic.example.com/nr')
    expect(options!.init.ajax.deny_list).toEqual([
      'bam.eu01.nr-data.net',
      NEW_RELIC_BEACON_PROXY_PATH,
      'clinic.example.com/nr',
    ])
    expect(options!.info).toMatchObject({
      beacon: 'bam.eu01.nr-data.net',
      errorBeacon: 'bam.eu01.nr-data.net',
      licenseKey: 'NRJS-abc',
      applicationID: '333',
      sa: 1,
    })
    expect(options!.loader_config).toEqual({
      accountID: '111',
      trustKey: '111',
      agentID: '222',
      licenseKey: 'NRJS-abc',
      applicationID: '333',
    })
  })

  it('defaults the US beacon and trustKey to accountId when omitted', () => {
    const options = buildNewRelicBrowserOptions(
      {
        accountId: '111',
        agentId: '222',
        licenseKey: 'NRJS-abc',
        applicationId: '333',
      },
      { pageHost: 'localhost:3300' },
    )
    expect(options!.info.beacon).toBe('bam.nr-data.net')
    expect(options!.loader_config.trustKey).toBe('111')
    expect(options!.init.proxy.beacon).toBe('localhost:3300/nr')
  })
})

describe('New Relic beacon host helpers', () => {
  it('accepts only nr-data.net hosts', () => {
    expect(isAllowedNewRelicBeaconHost('bam.nr-data.net')).toBe(true)
    expect(isAllowedNewRelicBeaconHost('https://bam.eu01.nr-data.net/')).toBe(true)
    expect(isAllowedNewRelicBeaconHost('gov-bam.nr-data.net')).toBe(true)
    expect(isAllowedNewRelicBeaconHost('evil.example.com')).toBe(false)
    expect(isAllowedNewRelicBeaconHost('nr-data.net.evil.com')).toBe(false)
  })

  it('falls back to the US beacon for unknown hosts', () => {
    expect(resolveNewRelicBeaconHost('')).toBe('bam.nr-data.net')
    expect(resolveNewRelicBeaconHost('evil.example.com')).toBe('bam.nr-data.net')
    expect(resolveNewRelicBeaconHost('bam.jp.nr-data.net')).toBe('bam.jp.nr-data.net')
  })

  it('builds the proxy target without a scheme', () => {
    expect(newRelicBeaconProxyTarget('https://clinic.example.com/')).toBe('clinic.example.com/nr')
  })
})
