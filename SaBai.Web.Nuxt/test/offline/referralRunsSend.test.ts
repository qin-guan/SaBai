import { QueryClient } from '@tanstack/vue-query'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const calls: { name: string, options: Record<string, unknown> }[] = []
let reply: unknown = {}
let failWith: Error | undefined

vi.mock('@sabai/sdk/clients', async (importOriginal) => {
  const original = await importOriginal<Record<string, unknown>>()
  const stub = (name: string) => (options: Record<string, unknown>) => {
    calls.push({ name, options })
    return { unwrap: () => (failWith ? Promise.reject(failWith) : Promise.resolve(reply)) }
  }
  return {
    ...original,
    saBaiAPIEndpointsReferralRunsCreatePostEndpoint: stub('create'),
    saBaiAPIEndpointsReferralRunsUpdatePutEndpoint: stub('update'),
    saBaiAPIEndpointsReferralRunsDeleteDeleteEndpoint: stub('delete'),
    saBaiAPIEndpointsReferralRunsCreateDayPostEndpoint: stub('day'),
    saBaiAPIEndpointsReferralsUpdateRunPatchEndpoint: stub('referralRun'),
    saBaiAPIEndpointsReferralsCreatePostEndpoint: stub('referralCreate'),
  }
})

const {
  createReferral,
  createReferralRun,
  createReferralRunDay,
  deleteReferralRun,
  updateReferralRun,
  updateReferralRunDetails,
} = await import('~/offline/mutations/referrals')
const { queryKeys } = await import('~/utils/api')

const ctx = () => ({ queryClient: new QueryClient(), headers: {}, replay: false })

beforeEach(() => {
  calls.length = 0
  reply = {}
  failWith = undefined
})

describe('referral run requests', () => {
  it('creates a run with its client id', async () => {
    await createReferralRun.send({ id: 'r1', date: '2026-12-08', time: '09:00:00', isAcceptingNewReferrals: true }, ctx())
    expect(calls[0]).toMatchObject({ name: 'create', options: { body: { id: 'r1', date: '2026-12-08', time: '09:00:00', isAcceptingNewReferrals: true } } })
  })

  it('sends every field when a run is updated', async () => {
    await updateReferralRunDetails.send({ id: 'r1', date: '2026-12-08', time: '13:00:00', isAcceptingNewReferrals: false }, ctx())
    expect(calls[0]).toMatchObject({ name: 'update', options: { path: { id: 'r1' }, body: { date: '2026-12-08', time: '13:00:00', isAcceptingNewReferrals: false } } })
  })

  it('treats a delete of a run that is already gone as done, and reports any other refusal', async () => {
    failWith = Object.assign(new Error('gone'), { name: 'ResponseError', status: 404 })
    await expect(deleteReferralRun.send({ id: 'r1', label: 'x' }, ctx())).resolves.toBeUndefined()

    failWith = Object.assign(new Error('still has referrals'), { name: 'ResponseError', status: 409 })
    await expect(deleteReferralRun.send({ id: 'r1', label: 'x' }, ctx())).rejects.toMatchObject({ status: 409 })
  })

  it('adds a clinic day and puts the new runs in the cache', async () => {
    reply = [
      { id: 'b', date: '2026-12-08', time: '13:00:00', isAcceptingNewReferrals: true, referralCount: 0, createdAt: 't', updatedAt: 't' },
      { id: 'a', date: '2026-12-08', time: '09:00:00', isAcceptingNewReferrals: true, referralCount: 0, createdAt: 't', updatedAt: 't' },
    ]
    const queryClient = new QueryClient()
    queryClient.setQueryData(queryKeys.referralRuns(), [])
    const created = await createReferralRunDay({ date: '2026-12-08' }, queryClient)
    expect(calls[0]).toMatchObject({ name: 'day', options: { body: { date: '2026-12-08' } } })
    expect(created).toHaveLength(2)
    expect((queryClient.getQueryData(queryKeys.referralRuns()) as { id: string }[]).map(r => r.id)).toEqual(['a', 'b'])
  })
})

describe('referral requests carrying a run', () => {
  it('creates a referral with its summary and run', async () => {
    await createReferral.send({ id: 'ref', consultId: 'c', referredFor: 'Acute', referralSummary: 'Chest pain', referralNotes: null, referralRunId: 'r1' }, ctx())
    expect(calls[0]).toMatchObject({
      name: 'referralCreate',
      options: { body: { id: 'ref', consultId: 'c', referredFor: 'Acute', referralSummary: 'Chest pain', referralNotes: null, referralRunId: 'r1' } },
    })
  })

  it('sends null rather than an empty summary or run', async () => {
    await createReferral.send({ id: 'ref', consultId: 'c', referredFor: 'Acute', referralSummary: '', referralNotes: null, referralRunId: '' }, ctx())
    expect(calls[0]!.options.body).toMatchObject({ referralSummary: null, referralRunId: null })
  })

  it('schedules and unschedules only the run', async () => {
    reply = { id: 'ref', referralState: 'New', referralRunId: 'r1' }
    await updateReferralRun.send({ id: 'ref', referralRunId: 'r1' }, ctx())
    await updateReferralRun.send({ id: 'ref', referralRunId: null }, ctx())
    expect(calls.map(c => c.options)).toEqual([
      expect.objectContaining({ path: { id: 'ref' }, body: { referralRunId: 'r1' } }),
      expect.objectContaining({ path: { id: 'ref' }, body: { referralRunId: null } }),
    ])
  })
})
