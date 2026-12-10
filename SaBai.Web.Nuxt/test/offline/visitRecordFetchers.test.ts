/**
 * The per-visit record lookups answer "no record yet" with null data, never an
 * error (vision guided test post-mortem: an errored lookup has no data and goes
 * back to loading on every live refresh, unmounting the form gated on it).
 */
import { describe, expect, it, vi } from 'vitest'

const sdk = vi.hoisted(() => ({
  saBaiAPIEndpointsVitalsGetByVisitGetEndpoint: vi.fn(),
  saBaiAPIEndpointsChildVitalsGetByVitalsGetEndpoint: vi.fn(),
  saBaiAPIEndpointsPubertyGetByVitalsGetEndpoint: vi.fn(),
  saBaiAPIEndpointsEyesightGetByVisitGetEndpoint: vi.fn(),
  saBaiAPIEndpointsDentalGetByVisitGetEndpoint: vi.fn(),
}))

vi.mock('@sabai/sdk/clients', async (importOriginal) => ({ ...(await importOriginal<object>()), ...sdk }))

const {
  fetchChildVitals,
  fetchPuberty,
  fetchVisitDental,
  fetchVisitEyesight,
  fetchVisitVitals,
} = await import('~/offline/mutations/visitRecords')

const answer = (body: unknown) => ({ unwrap: () => Promise.resolve(body) })
const fail = (status?: number) => ({
  unwrap: () => Promise.reject(Object.assign(new Error(`HTTP ${status ?? 'network'}`), status === undefined ? {} : { status })),
})

const LOOKUPS = [
  ['vitals', fetchVisitVitals, sdk.saBaiAPIEndpointsVitalsGetByVisitGetEndpoint],
  ['child vitals', fetchChildVitals, sdk.saBaiAPIEndpointsChildVitalsGetByVitalsGetEndpoint],
  ['puberty', fetchPuberty, sdk.saBaiAPIEndpointsPubertyGetByVitalsGetEndpoint],
  ['eyesight', fetchVisitEyesight, sdk.saBaiAPIEndpointsEyesightGetByVisitGetEndpoint],
  ['dental', fetchVisitDental, sdk.saBaiAPIEndpointsDentalGetByVisitGetEndpoint],
] as const

describe.each(LOOKUPS)('the %s lookup', (_name, fetch, endpoint) => {
  it('returns the saved record', async () => {
    endpoint.mockReturnValueOnce(answer({ id: 'r1' }))
    await expect(fetch('id-1')).resolves.toEqual({ id: 'r1' })
  })

  it('returns null when nothing was recorded yet (404)', async () => {
    endpoint.mockReturnValueOnce(fail(404))
    await expect(fetch('id-1')).resolves.toBeNull()
  })

  it('still fails on a real error', async () => {
    endpoint.mockReturnValueOnce(fail(500))
    await expect(fetch('id-1')).rejects.toThrow('HTTP 500')
    endpoint.mockReturnValueOnce(fail())
    await expect(fetch('id-1')).rejects.toThrow('HTTP network')
  })
})
