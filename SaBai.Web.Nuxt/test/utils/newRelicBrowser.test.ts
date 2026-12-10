import { describe, expect, it } from 'vitest'
import { buildNewRelicBrowserOptions } from '../../app/utils/newRelicBrowser'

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
    expect(buildNewRelicBrowserOptions(undefined)).toBeNull()
    expect(buildNewRelicBrowserOptions({})).toBeNull()
    expect(buildNewRelicBrowserOptions({ ...complete, licenseKey: '' })).toBeNull()
    expect(buildNewRelicBrowserOptions({ ...complete, applicationId: '  ' })).toBeNull()
  })

  it('builds agent options with distributed tracing enabled', () => {
    const options = buildNewRelicBrowserOptions(complete)
    expect(options).not.toBeNull()
    expect(options!.init.distributed_tracing.enabled).toBe(true)
    expect(options!.init.distributed_tracing.cors_use_tracecontext_headers).toBe(true)
    expect(options!.init.ajax.deny_list).toEqual(['bam.eu01.nr-data.net'])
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
    const options = buildNewRelicBrowserOptions({
      accountId: '111',
      agentId: '222',
      licenseKey: 'NRJS-abc',
      applicationId: '333',
    })
    expect(options!.info.beacon).toBe('bam.nr-data.net')
    expect(options!.loader_config.trustKey).toBe('111')
  })
})
