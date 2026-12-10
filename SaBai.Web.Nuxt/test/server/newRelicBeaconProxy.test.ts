import { describe, expect, it } from 'vitest'
import { newRelicUpstreamUrl } from '../../server/utils/newRelicBeaconProxy'

describe('newRelicUpstreamUrl', () => {
  it('maps /nr paths onto the configured beacon host', () => {
    expect(newRelicUpstreamUrl('bam.nr-data.net', '/nr/1/asdf?a=123')).toBe(
      'https://bam.nr-data.net/1/asdf?a=123',
    )
    expect(newRelicUpstreamUrl('bam.eu01.nr-data.net', '/nr/events/1/x')).toBe(
      'https://bam.eu01.nr-data.net/events/1/x',
    )
  })

  it('falls back to the US beacon when the configured host is not New Relic', () => {
    expect(newRelicUpstreamUrl('evil.example.com', '/nr/1')).toBe('https://bam.nr-data.net/1')
  })
})
