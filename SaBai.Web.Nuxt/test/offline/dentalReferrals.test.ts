import { QueryClient } from '@tanstack/vue-query'
import { describe, expect, it, vi } from 'vitest'
import {
  createReferral,
  referralKindOf,
  updateReferralDetails,
  type ConsultReferral,
  type ReferralDetail,
  type ReferralListEntry,
} from '~/offline/mutations/referrals'
import { getOfflineMutation } from '~/offline/defineOfflineMutation'
import { queryKeys } from '~/utils/api'
import { isDentalReferral, matchesReferral, type ReferralListItem } from '~/utils/referral'

// Capture the bodies sent instead of calling the API.
const sent = vi.hoisted(() => ({ create: [] as Array<Record<string, unknown>>, details: [] as Array<{ path: unknown, body: Record<string, unknown> }> }))
vi.mock('@sabai/sdk/clients', async (importOriginal) => {
  const actual = await importOriginal<Record<string, unknown>>()
  return {
    ...actual,
    saBaiAPIEndpointsReferralsCreatePostEndpoint: (opts: { body: Record<string, unknown> }) => {
      sent.create.push(opts.body)
      return { unwrap: async () => ({}) }
    },
    saBaiAPIEndpointsReferralsUpdateDetailsPatchEndpoint: (opts: { path: unknown, body: Record<string, unknown> }) => {
      sent.details.push({ path: opts.path, body: opts.body })
      return { unwrap: async () => ({}) }
    },
  }
})

const dentalConsultId = '01930000-0000-7000-8000-0000000000d1'
const visitId = '01930000-0000-7000-8000-0000000000a1'
const referralId = '01930000-0000-7000-8000-000000000001'

const dentalVars = {
  id: referralId,
  dentalConsultId,
  visitId,
  referredFor: 'Extraction',
  referralNotes: 'Deep caries',
  priority: 'Urgent' as const,
  recommendedFacility: 'Provincial Dental Clinic',
}

const context = {
  patientId: '01930000-0000-7000-8000-000000000042',
  patientName: 'Sokha Chan',
  hasPhoto: false,
  villageCodeId: '01930000-0000-7000-8000-000000000002',
  villageCode: 'SB',
  villageColorHex: '#2563eb',
  doctorId: null,
  doctorNickname: null,
  consultDate: '2026-11-10T07:45:00Z',
}

describe('dental referrals (offline create)', () => {
  it('is registered and is Dental only when it has a dental consult', () => {
    expect(getOfflineMutation('referrals.details')).toBe(updateReferralDetails)
    expect(referralKindOf(dentalVars)).toBe('Dental')
    expect(referralKindOf({})).toBe('Medical')
  })

  it('adds an optimistic Dental referral to the visit\'s dental list, not the consult lists', () => {
    const qc = new QueryClient()
    createReferral.optimistic!(dentalVars, qc)
    createReferral.optimistic!(dentalVars, qc)
    const list = qc.getQueryData<ConsultReferral[]>(queryKeys.dentalReferrals(visitId))!
    expect(list).toHaveLength(1)
    expect(list[0]).toMatchObject({
      id: referralId,
      kind: 'Dental',
      visitId,
      consultId: null,
      dentalConsultId,
      priority: 'Urgent',
      recommendedFacility: 'Provincial Dental Clinic',
      referralState: 'New',
    })
    expect(qc.getQueryCache().findAll({ queryKey: ['referrals', 'consult'] })).toHaveLength(0)
  })

  it('with context it also reaches the referral list and detail with no doctor', () => {
    const qc = new QueryClient()
    qc.setQueryData<ReferralListEntry[]>(queryKeys.referrals(), [])
    createReferral.optimistic!({ ...dentalVars, context }, qc)
    expect(qc.getQueryData<ReferralListEntry[]>(queryKeys.referrals())![0]).toMatchObject({ kind: 'Dental', doctorId: null, consultId: null, priority: 'Urgent' })
    expect(qc.getQueryData<ReferralDetail>(queryKeys.referral(referralId))).toMatchObject({ doctorNickname: null, doctorId: null, recommendedFacility: 'Provincial Dental Clinic' })
  })

  it('sends dentalConsultId (and no consultId) with priority and facility, resending the client id', async () => {
    await createReferral.send(dentalVars, { headers: {}, replay: false })
    const body = sent.create.at(-1)!
    expect(body).toMatchObject({ id: referralId, dentalConsultId, referredFor: 'Extraction', priority: 'Urgent', recommendedFacility: 'Provincial Dental Clinic' })
    expect(body).not.toHaveProperty('consultId')
  })

  it('a medical write queued before kinds existed still replays as Medical', async () => {
    const consultId = '01930000-0000-7000-8000-000000000010'
    const queued = { id: referralId, consultId, referredFor: 'Diagnostic', referralNotes: null }
    await createReferral.send(queued, { headers: {}, replay: true })
    expect(sent.create.at(-1)).toMatchObject({ id: referralId, consultId, priority: null, recommendedFacility: null })
    expect(sent.create.at(-1)).not.toHaveProperty('dentalConsultId')

    const qc = new QueryClient()
    createReferral.optimistic!(queued, qc)
    expect(qc.getQueryData<ConsultReferral[]>(queryKeys.referralsByConsult(consultId))![0]).toMatchObject({ kind: 'Medical', consultId, dentalConsultId: null })
    expect(createReferral.dependsOn!(queued)).toEqual([consultId])
  })

  it('depends on the dental consult it belongs to', () => {
    expect(createReferral.dependsOn!(dentalVars)).toEqual([dentalConsultId])
  })

  it('reverts by removing it from the dental list and the other caches', () => {
    const qc = new QueryClient()
    qc.setQueryData<ReferralListEntry[]>(queryKeys.referrals(), [])
    createReferral.optimistic!({ ...dentalVars, context }, qc)
    createReferral.revert!(dentalVars, qc)
    expect(qc.getQueryData(queryKeys.dentalReferrals(visitId))).toEqual([])
    expect(qc.getQueryData(queryKeys.referrals())).toEqual([])
    expect(qc.getQueryData(queryKeys.referral(referralId))).toBeUndefined()
  })
})

describe('referral details edit', () => {
  it('replaces what it is for, notes, priority and facility in the dental list, list and detail', () => {
    const qc = new QueryClient()
    qc.setQueryData<ReferralListEntry[]>(queryKeys.referrals(), [])
    createReferral.optimistic!({ ...dentalVars, context }, qc)
    const before = qc.getQueryData<ConsultReferral[]>(queryKeys.dentalReferrals(visitId))!
    updateReferralDetails.optimistic!({ id: referralId, referredFor: 'Perio', referralNotes: null, priority: null, recommendedFacility: 'Clinic B' }, qc)
    updateReferralDetails.optimistic!({ id: referralId, referredFor: 'Perio', referralNotes: null, priority: null, recommendedFacility: 'Clinic B' }, qc)

    expect(before[0]!.referredFor).toBe('Extraction')
    const expected = { referredFor: 'Perio', referralNotes: null, priority: null, recommendedFacility: 'Clinic B' }
    expect(qc.getQueryData<ConsultReferral[]>(queryKeys.dentalReferrals(visitId))![0]).toMatchObject(expected)
    expect(qc.getQueryData<ReferralListEntry[]>(queryKeys.referrals())![0]).toMatchObject(expected)
    expect(qc.getQueryData<ReferralDetail>(queryKeys.referral(referralId))).toMatchObject(expected)
  })

  it('also edits a medical referral\'s consult list', () => {
    const qc = new QueryClient()
    const consultId = '01930000-0000-7000-8000-000000000010'
    createReferral.optimistic!({ id: referralId, consultId, referredFor: 'Diagnostic', referralNotes: null }, qc)
    updateReferralDetails.optimistic!({ id: referralId, referredFor: 'Surgery', referralNotes: 'x', priority: 'Early', recommendedFacility: null }, qc)
    expect(qc.getQueryData<ConsultReferral[]>(queryKeys.referralsByConsult(consultId))![0]).toMatchObject({ referredFor: 'Surgery', priority: 'Early' })
  })

  it('sends the four fields as a unit to the referral\'s details endpoint', async () => {
    const vars = { id: referralId, referredFor: 'Perio', referralNotes: null, priority: null, recommendedFacility: 'Clinic B' }
    await updateReferralDetails.send(vars, { headers: {}, replay: false })
    expect(sent.details.at(-1)).toEqual({
      path: { id: referralId },
      body: { referredFor: 'Perio', referralNotes: null, priority: null, recommendedFacility: 'Clinic B' },
    })
  })
})

describe('dental referrals in the referral list helpers', () => {
  const row = (extra: Partial<ReferralListItem>) => ({ patientName: 'A', villageCode: 'SB', referredFor: 'Other', referralState: 'New', ...extra }) as ReferralListItem

  it('treats a row cached before kinds existed as Medical', () => {
    expect(isDentalReferral(row({}))).toBe(false)
    expect(isDentalReferral(row({ kind: 'Dental' }))).toBe(true)
  })

  it('finds dental referrals by kind or recommended facility in the search', () => {
    expect(matchesReferral(row({ kind: 'Dental' }), { search: 'dental' })).toBe(true)
    expect(matchesReferral(row({}), { search: 'dental' })).toBe(false)
    expect(matchesReferral(row({ recommendedFacility: 'Provincial Dental Clinic' }), { search: 'provincial' })).toBe(true)
  })
})
