import { QueryClient } from '@tanstack/vue-query'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const calls: { name: string, options: Record<string, unknown> }[] = []

vi.mock('@sabai/sdk/clients', async (importOriginal) => {
  const original = await importOriginal<Record<string, unknown>>()
  const stub = (name: string) => (options: Record<string, unknown>) => {
    calls.push({ name, options })
    return { unwrap: () => Promise.resolve({}) }
  }
  return {
    ...original,
    saBaiAPIEndpointsEyesightCreatePostEndpoint: stub('create'),
    saBaiAPIEndpointsEyesightUpdateByVisitPatchEndpoint: stub('update'),
  }
})

const { createEyesight, updateEyesight } = await import('~/offline/mutations/visitRecords')

const ctx = () => ({ queryClient: new QueryClient(), headers: {}, replay: false })
const answers = { rightEyeDegree: { fingers: true, hand: false, light: null } }

beforeEach(() => {
  calls.length = 0
})

describe('eyesight requests carry the low-vision answers', () => {
  it('sends them on create and on update', async () => {
    await createEyesight.send({ id: 'e-1', visitId: 'v-1', recordedAt: 'x', fields: { rightEyeDegree: 'CF', lowVisionResults: answers } }, ctx())
    await updateEyesight.send({ id: 'e-1', visitId: 'v-1', recordedAt: 'x', fields: { rightEyeDegree: 'CF', lowVisionResults: answers } }, ctx())
    expect(calls[0]!.options.body).toMatchObject({ id: 'e-1', visitId: 'v-1', lowVisionResults: answers })
    expect(calls[1]!.options.body).toMatchObject({ lowVisionResults: answers })
  })

  it('replays a write queued before the answers existed without them', async () => {
    await updateEyesight.send({ id: 'e-1', visitId: 'v-1', recordedAt: 'x', fields: { rightEyeDegree: '6/9' } }, ctx())
    expect(calls[0]!.options.body).toEqual({ rightEyeDegree: '6/9' })
  })
})
