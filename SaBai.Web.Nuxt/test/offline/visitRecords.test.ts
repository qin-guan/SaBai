import { describe, expect, it, vi } from 'vitest'
import {
  createChildVitals,
  createConsult,
  createEyesight,
  createPuberty,
  createVitals,
  saveDental,
  updateChildVitals,
  updateConsult,
  updateEyesight,
  updatePuberty,
  updateVitals,
  type CreateConsultVars,
  type SaveVitalsVars,
  type UpdateConsultVars,
} from '~/offline/mutations/visitRecords'
import { getOfflineMutation } from '~/offline/defineOfflineMutation'
import { queryKeys } from '~/utils/api'
import { newQueryClient } from './helpers'

const journey = { vitals: false, vision: false, consult: false, dental: false, dentalReferred: false, pharmacyOrders: 0, pharmacyPending: 0 }

const vitalsVars = (fields: SaveVitalsVars['fields'], id = 'v-1'): SaveVitalsVars => ({
  id,
  visitId: 'visit-1',
  recordedAt: '2026-11-14T08:00:00.000Z',
  fields,
})

describe('dental save from before dental referrals were referrals', () => {
  it('a queued write that still carries the removed referral fields ignores them', () => {
    const queryClient = newQueryClient()
    const queued = {
      id: 'new',
      visitId: 'visit-1',
      recordedAt: 'x',
      fields: { chiefComplaint: 'pain', diagnoses: [], referredFor: 'Extraction', referralPriority: 'Urgent', referralNotes: 'n', recommendedFacility: 'f' },
    } as unknown as Parameters<NonNullable<typeof saveDental.optimistic>>[0]
    saveDental.optimistic!(queued, queryClient)
    const cached = queryClient.getQueryData<Record<string, unknown>>(queryKeys.dental('visit-1'))!
    expect(cached.chiefComplaint).toBe('pain')
    for (const name of ['referredFor', 'referralPriority', 'referralNotes', 'recommendedFacility'])
      expect(cached).not.toHaveProperty(name)
  })
})

describe('visit record mutations', () => {
  it('registers every definition by key', () => {
    for (const def of [createVitals, updateVitals, createChildVitals, updateChildVitals, createPuberty, updatePuberty, createEyesight, updateEyesight, saveDental, createConsult, updateConsult])
      expect(getOfflineMutation(def.key)).toBe(def)
  })

  it('a vitals create fills the per-visit query and marks the journey step', () => {
    const queryClient = newQueryClient()
    queryClient.setQueryData(['patients', 'visits', 'p-1'], { visits: [{ id: 'visit-1', journey }, { id: 'visit-2', journey }] })
    queryClient.setQueryData(queryKeys.patientsWithLatestVisit(), { patients: [{ id: 'p-1', lastVisitId: 'visit-1', lastVisitJourney: journey }] })
    const vars = vitalsVars({ height: 150, weight: null, others: 'ok' })

    createVitals.optimistic!(vars, queryClient)
    createVitals.optimistic!(vars, queryClient)

    expect(queryClient.getQueryData(queryKeys.vitals('visit-1'))).toMatchObject({ id: 'v-1', visitId: 'visit-1', height: 150, weight: null, others: 'ok' })
    const visits = queryClient.getQueryData<{ visits: { id: string, journey: typeof journey & { vitalsAt?: string } }[] }>(['patients', 'visits', 'p-1'])!.visits
    expect(visits[0]!.journey).toMatchObject({ vitals: true, vitalsAt: vars.recordedAt })
    expect(visits[1]!.journey.vitals).toBe(false)
    expect(queryClient.getQueryData<{ patients: { lastVisitJourney: { vitals: boolean } }[] }>(queryKeys.patientsWithLatestVisit())!.patients[0]!.lastVisitJourney.vitals).toBe(true)
  })

  it('a vitals update keeps the saved record id and only applies set fields, like the PATCH', () => {
    const queryClient = newQueryClient()
    const saved = { id: 'server-id', visitId: 'visit-1', height: 150, weight: 50 }
    queryClient.setQueryData(queryKeys.vitals('visit-1'), saved)

    updateVitals.optimistic!(vitalsVars({ height: 151, weight: null }, 'server-id'), queryClient)

    expect(queryClient.getQueryData(queryKeys.vitals('visit-1'))).toMatchObject({ id: 'server-id', height: 151, weight: 50 })
    expect(saved.height).toBe(150)
  })

  it('child vitals are cached under their vitals record, and wait for it', () => {
    const queryClient = newQueryClient()
    const vars = { id: 'cv-1', vitalsId: 'v-1', visitId: 'visit-1', patientId: 'p-1', fields: { pallor: true, scoliosis: 'mild' } }

    createChildVitals.optimistic!(vars, queryClient)
    createChildVitals.optimistic!(vars, queryClient)

    expect(queryClient.getQueryData(queryKeys.childVitals('v-1'))).toMatchObject({ id: 'cv-1', vitalsId: 'v-1', pallor: true, scoliosis: 'mild', heart: null })
    expect(createChildVitals.dependsOn!(vars)).toEqual(['v-1', 'visit-1', 'p-1'])

    // A PATCH only applies what was answered and keeps the saved record's id.
    updateChildVitals.optimistic!({ ...vars, id: 'ignored', fields: { pallor: false, scoliosis: null } }, queryClient)
    expect(queryClient.getQueryData(queryKeys.childVitals('v-1'))).toMatchObject({ id: 'cv-1', pallor: false, scoliosis: 'mild' })
  })

  it('a puberty assessment is cached under its vitals record', () => {
    const queryClient = newQueryClient()
    const vars = { id: 'pu-1', vitalsId: 'v-1', visitId: 'visit-1', fields: { thelarche: true, thelarcheAge: 11 } }

    createPuberty.optimistic!(vars, queryClient)

    expect(queryClient.getQueryData(queryKeys.puberty('v-1'))).toMatchObject({ id: 'pu-1', thelarche: true, thelarcheAge: 11, menarche: null })
    expect(updatePuberty.baseQueries!(vars)).toEqual([queryKeys.puberty('v-1')])
  })

  it('an eyesight edit leaves unset fields alone', () => {
    const queryClient = newQueryClient()
    queryClient.setQueryData(queryKeys.eyesight('visit-1'), { id: 'e-1', visitId: 'visit-1', leftEyeDegree: '6/9', comments: 'old' })

    updateEyesight.optimistic!({ id: 'e-1', visitId: 'visit-1', recordedAt: 'x', fields: { rightEyeDegree: '6/6' } }, queryClient)

    expect(queryClient.getQueryData(queryKeys.eyesight('visit-1'))).toMatchObject({ id: 'e-1', leftEyeDegree: '6/9', rightEyeDegree: '6/6', comments: 'old' })
  })

  it('an eyesight save carries the after-glasses readings into the cached copy', () => {
    const queryClient = newQueryClient()

    createEyesight.optimistic!({ id: 'e-1', visitId: 'visit-1', recordedAt: 'x', fields: { rightEyeDegreeAfterGlasses: '6/6', leftEyeDegreeAfterGlasses: '6/9-1' } }, queryClient)

    expect(queryClient.getQueryData(queryKeys.eyesight('visit-1'))).toMatchObject({
      id: 'e-1',
      rightEyeDegreeAfterGlasses: '6/6',
      leftEyeDegreeAfterGlasses: '6/9-1',
      leftEyeDegree: null,
    })
  })

  it('an eyesight edit without after-glasses fields keeps them; an empty string clears them', () => {
    const queryClient = newQueryClient()
    queryClient.setQueryData(queryKeys.eyesight('visit-1'), { id: 'e-1', visitId: 'visit-1', rightEyeDegreeAfterGlasses: '6/6', leftEyeDegreeAfterGlasses: '6/9' })

    updateEyesight.optimistic!({ id: 'e-1', visitId: 'visit-1', recordedAt: 'x', fields: { rightEyeDegree: '6/12' } }, queryClient)
    expect(queryClient.getQueryData(queryKeys.eyesight('visit-1'))).toMatchObject({ rightEyeDegreeAfterGlasses: '6/6', leftEyeDegreeAfterGlasses: '6/9' })

    updateEyesight.optimistic!({ id: 'e-1', visitId: 'visit-1', recordedAt: 'x', fields: { rightEyeDegreeAfterGlasses: '' } }, queryClient)
    expect(queryClient.getQueryData(queryKeys.eyesight('visit-1'))).toMatchObject({ rightEyeDegreeAfterGlasses: null, leftEyeDegreeAfterGlasses: '6/9' })
  })

  it('a cached or queued eyesight written before the after-glasses fields existed still applies, with them null', () => {
    const queryClient = newQueryClient()
    // Persisted cache entry from an older build: no after-glasses keys at all.
    queryClient.setQueryData(queryKeys.eyesight('visit-1'), { id: 'e-1', visitId: 'visit-1', leftEyeDegree: '6/9', comments: 'old' })

    updateEyesight.optimistic!({ id: 'e-1', visitId: 'visit-1', recordedAt: 'x', fields: { comments: 'new' } }, queryClient)

    const record = queryClient.getQueryData(queryKeys.eyesight('visit-1'))
    expect(record).toMatchObject({ leftEyeDegree: '6/9', comments: 'new', leftEyeDegreeAfterGlasses: null, rightEyeDegreeAfterGlasses: null })
  })

  describe('low-vision answers', () => {
    const rec = (queryClient: ReturnType<typeof newQueryClient>) => queryClient.getQueryData<Record<string, unknown>>(queryKeys.eyesight('visit-1'))!
    const save = (queryClient: ReturnType<typeof newQueryClient>, fields: Record<string, unknown>, create = false) =>
      (create ? createEyesight : updateEyesight).optimistic!({ id: 'e-1', visitId: 'visit-1', recordedAt: 'x', fields } as never, queryClient)

    it('a create with answers caches them and the reading they stand for', () => {
      const queryClient = newQueryClient()
      save(queryClient, { rightEyeDegree: '6/9', lowVisionResults: { rightEyeDegree: { fingers: false, hand: true, light: null } } }, true)
      expect(rec(queryClient)).toMatchObject({ rightEyeDegree: 'HM', lowVisionResults: { rightEyeDegree: { fingers: false, hand: true, light: null } } })
    })

    it('keeps a 6/60 or 6/120 reading with its answers', () => {
      const queryClient = newQueryClient()
      save(queryClient, { leftEyeDegreeAfterGlasses: '6/120', lowVisionResults: { leftEyeDegreeAfterGlasses: { fingers: true, hand: false, light: false } } })
      expect(rec(queryClient)).toMatchObject({ leftEyeDegreeAfterGlasses: '6/120', lowVisionResults: { leftEyeDegreeAfterGlasses: { fingers: true, hand: false, light: false } } })
    })

    it('answers sent alone apply to the cached reading', () => {
      const queryClient = newQueryClient()
      queryClient.setQueryData(queryKeys.eyesight('visit-1'), { id: 'e-1', visitId: 'visit-1', rightEyeDegree: 'CF', lowVisionResults: null })
      save(queryClient, { lowVisionResults: { rightEyeDegree: { fingers: false, hand: false, light: false } } })
      expect(rec(queryClient)).toMatchObject({ rightEyeDegree: 'NLP' })
    })

    it('a reading sent without answers drops its answers; other readings keep theirs', () => {
      const queryClient = newQueryClient()
      queryClient.setQueryData(queryKeys.eyesight('visit-1'), {
        id: 'e-1',
        visitId: 'visit-1',
        rightEyeDegree: 'HM',
        leftEyeDegree: 'LP',
        lowVisionResults: { rightEyeDegree: { fingers: false, hand: true, light: null }, leftEyeDegree: { fingers: false, hand: false, light: true } },
      })
      save(queryClient, { rightEyeDegree: '6/12' })
      expect(rec(queryClient)).toMatchObject({ rightEyeDegree: '6/12', leftEyeDegree: 'LP', lowVisionResults: { leftEyeDegree: { fingers: false, hand: false, light: true } } })
      expect(rec(queryClient).lowVisionResults).not.toHaveProperty('rightEyeDegree')
    })

    it('a cached record and a queued save from before the answers existed still apply', () => {
      const queryClient = newQueryClient()
      // Persisted cache entry from an older build: no lowVisionResults key at all.
      queryClient.setQueryData(queryKeys.eyesight('visit-1'), { id: 'e-1', visitId: 'visit-1', leftEyeDegree: 'CF', rightEyeDegree: '6/9' })
      // Queued mutation from an older build: its fields never had lowVisionResults.
      save(queryClient, { rightEyeDegree: '6/6', comments: 'seen' })
      expect(rec(queryClient)).toMatchObject({ leftEyeDegree: 'CF', rightEyeDegree: '6/6', comments: 'seen', lowVisionResults: null })
    })

    it('tolerates a response carrying isEmpty or null results', () => {
      const queryClient = newQueryClient()
      queryClient.setQueryData(queryKeys.eyesight('visit-1'), { id: 'e-1', visitId: 'visit-1', rightEyeDegree: '6/6', lowVisionResults: { isEmpty: true } })
      save(queryClient, { comments: 'x' })
      expect(rec(queryClient)).toMatchObject({ rightEyeDegree: '6/6', lowVisionResults: null })
    })
  })

  it('a dental save replaces the record and keeps an existing id', () => {
    const queryClient = newQueryClient()
    queryClient.setQueryData(queryKeys.dental('visit-1'), { id: 'd-1', visitId: 'visit-1', chiefComplaint: 'old', diagnoses: ['a'] })

    saveDental.optimistic!({ id: 'new', visitId: 'visit-1', recordedAt: 'x', fields: { chiefComplaint: 'pain', diagnoses: ['b'] } }, queryClient)

    expect(queryClient.getQueryData(queryKeys.dental('visit-1'))).toMatchObject({ id: 'd-1', chiefComplaint: 'pain', diagnoses: ['b'] })
  })

  it('a consult is added once, first, to the visit list and its own query', () => {
    const queryClient = newQueryClient()
    queryClient.setQueryData(queryKeys.consults('visit-1'), [{ id: 'older', visitId: 'visit-1' }])
    const vars: CreateConsultVars = {
      id: 'c-1',
      visitId: 'visit-1',
      doctorId: 'u-1',
      doctorNickname: 'Dr A',
      date: '2026-11-14T09:00:00.000Z',
      consultation: 'cough',
      diagnoses: [{ id: 'dx-1', details: 'cold', category: 'Other' as never }],
    }

    createConsult.optimistic!(vars, queryClient)
    createConsult.optimistic!(vars, queryClient)

    const list = queryClient.getQueryData<{ id: string, diagnoses: { id: string, consultId: string }[] }[]>(queryKeys.consults('visit-1'))!
    expect(list.map(c => c.id)).toEqual(['c-1', 'older'])
    expect(list[0]!.diagnoses).toEqual([expect.objectContaining({ id: 'dx-1', consultId: 'c-1' })])
    expect(queryClient.getQueryData(queryKeys.consult('c-1'))).toMatchObject({ id: 'c-1', doctorNickname: 'Dr A' })
  })

  it('a consult carries its referral summary and is not edit-locked', () => {
    const queryClient = newQueryClient()
    createConsult.optimistic!({
      id: 'c-2',
      visitId: 'visit-1',
      doctorId: 'u-1',
      doctorNickname: 'Dr A',
      date: '2026-11-14T09:00:00.000Z',
      referredFor: 'Acute',
      referralSummary: 'Chest pain',
      diagnoses: [],
    }, queryClient)
    expect(queryClient.getQueryData(queryKeys.consult('c-2'))).toMatchObject({ referralSummary: 'Chest pain', isEditLocked: false })
  })

  it('writes its own record and depends on the visit (and patient, when known)', () => {
    expect(createVitals.recordIds!(vitalsVars({}, 'v-1'))).toEqual(['v-1'])
    expect(createVitals.creates).toBe(true)
    expect(createVitals.dependsOn!(vitalsVars({}, 'v-1'))).toEqual(['visit-1'])
    // With the patient known, a waiting or failed registration holds it back too.
    expect(createVitals.dependsOn!({ ...vitalsVars({}, 'v-1'), patientId: 'p-1' })).toEqual(['visit-1', 'p-1'])
    expect(updateVitals.baseQueries!(vitalsVars({}, 'v-1'))).toEqual([queryKeys.vitals('visit-1')])
  })
})

describe('consult amend', () => {
  const amend: UpdateConsultVars = {
    id: 'c-1',
    visitId: 'visit-1',
    patientId: 'p-1',
    pastMedicalHistory: '',
    consultation: 'cough, better',
    treatmentPlan: 'rest',
    remarks: '',
    diagnoses: [
      { id: 'dx-1', details: 'cold', category: 'Other' as never },
      { id: 'dx-new', details: 'asthma', category: 'Other' as never },
    ],
  }
  const amendWithReferral: UpdateConsultVars = {
    ...amend,
    referralSummary: '  ECG needed ',
    referralNotes: ' Fasting ',
  }
  const saved = {
    id: 'c-1',
    visitId: 'visit-1',
    date: '2026-11-14T09:00:00.000Z',
    pastMedicalHistory: 'asthma',
    consultation: 'cough',
    treatmentPlan: null,
    referredFor: 'Acute',
    referralSummary: 'Chest pain',
    referralNotes: null,
    remarks: 'old',
    doctorId: 'u-1',
    doctorNickname: 'A',
    diagnoses: [{ id: 'dx-1', consultId: 'c-1', details: 'flu', category: 'Other' }, { id: 'dx-gone', consultId: 'c-1', details: 'x', category: 'Other' }],
    isEditLocked: false,
  }

  it('PATCHes the text fields and diagnoses, sending cleared fields as empty strings and no referral fields when none were set', async () => {
    const request = vi.fn((opts: unknown) => ({ unwrap: async () => opts }))
    vi.resetModules()
    vi.doMock('@sabai/sdk/clients', async importOriginal => ({
      ...(await importOriginal<object>()),
      saBaiAPIEndpointsConsultsUpdatePatchEndpoint: (opts: unknown) => request(opts),
    }))
    const { updateConsult: fresh } = await import('~/offline/mutations/visitRecords')
    await fresh.send(amend, { queryClient: newQueryClient(), headers: {}, replay: false })
    vi.doUnmock('@sabai/sdk/clients')
    vi.resetModules()

    const opts = request.mock.calls[0]![0] as { path: unknown, body: Record<string, unknown> }
    expect(opts.path).toEqual({ id: 'c-1' })
    expect(opts.body).toEqual({
      pastMedicalHistory: '',
      consultation: 'cough, better',
      treatmentPlan: 'rest',
      remarks: '',
      diagnoses: [
        { id: 'dx-1', details: 'cold', category: 'Other' },
        { id: 'dx-new', details: 'asthma', category: 'Other' },
      ],
    })
    expect(opts.body).not.toHaveProperty('referredFor')
    expect(opts.body).not.toHaveProperty('referralSummary')
    expect(opts.body).not.toHaveProperty('referralNotes')
  })

  it('PATCHes referral summary and notes when the amend includes them', async () => {
    const request = vi.fn((opts: unknown) => ({ unwrap: async () => opts }))
    vi.resetModules()
    vi.doMock('@sabai/sdk/clients', async importOriginal => ({
      ...(await importOriginal<object>()),
      saBaiAPIEndpointsConsultsUpdatePatchEndpoint: (opts: unknown) => request(opts),
    }))
    const { updateConsult: fresh } = await import('~/offline/mutations/visitRecords')
    await fresh.send(amendWithReferral, { queryClient: newQueryClient(), headers: {}, replay: false })
    vi.doUnmock('@sabai/sdk/clients')
    vi.resetModules()

    const opts = request.mock.calls[0]![0] as { path: unknown, body: Record<string, unknown> }
    expect(opts.body).toMatchObject({
      referralSummary: '  ECG needed ',
      referralNotes: ' Fasting ',
    })
    expect(opts.body).not.toHaveProperty('referredFor')
  })

  it('edits the consult in the visit list and its own query, once, without touching the referral type or the old cache objects', () => {
    const queryClient = newQueryClient()
    const other = { ...saved, id: 'c-0' }
    const list = [saved, other]
    queryClient.setQueryData(queryKeys.consults('visit-1'), list)
    queryClient.setQueryData(queryKeys.consult('c-1'), saved)

    updateConsult.optimistic!(amend, queryClient)
    updateConsult.optimistic!(amend, queryClient)

    const after = queryClient.getQueryData<typeof saved[]>(queryKeys.consults('visit-1'))!
    expect(after[0]).toMatchObject({ consultation: 'cough, better', pastMedicalHistory: '', remarks: '', referredFor: 'Acute', referralSummary: 'Chest pain', doctorNickname: 'A', isEditLocked: false })
    expect(after[0]!.diagnoses.map(d => d.id)).toEqual(['dx-1', 'dx-new'])
    expect(after[1]).toBe(other)
    expect(queryClient.getQueryData(queryKeys.consult('c-1'))).toMatchObject({ treatmentPlan: 'rest', diagnoses: [expect.objectContaining({ id: 'dx-1', consultId: 'c-1' }), expect.objectContaining({ id: 'dx-new' })] })
    expect(saved.consultation).toBe('cough')
    expect(list[0]).toBe(saved)
  })

  it('updates referral summary and notes on the consult and its cached referral copies', () => {
    const queryClient = newQueryClient()
    queryClient.setQueryData(queryKeys.consults('visit-1'), [saved])
    queryClient.setQueryData(queryKeys.consult('c-1'), saved)
    queryClient.setQueryData(queryKeys.referralsByConsult('c-1'), [
      { id: 'r-1', consultId: 'c-1', referralSummary: 'Chest pain', referralNotes: 'old' },
    ])
    queryClient.setQueryData(queryKeys.referrals(), [
      { id: 'r-1', consultId: 'c-1', referralSummary: 'Chest pain', referralNotes: 'old' },
      { id: 'r-other', consultId: 'c-9', referralSummary: 'Keep', referralNotes: 'Keep' },
    ])

    updateConsult.optimistic!(amendWithReferral, queryClient)

    expect(queryClient.getQueryData<typeof saved>(queryKeys.consult('c-1'))).toMatchObject({
      referralSummary: 'ECG needed',
      referralNotes: 'Fasting',
      referredFor: 'Acute',
    })
    expect(queryClient.getQueryData<Array<{ id: string, referralNotes: string | null }>>(queryKeys.referralsByConsult('c-1'))![0])
      .toMatchObject({ referralSummary: 'ECG needed', referralNotes: 'Fasting' })
    const referrals = queryClient.getQueryData<Array<{ id: string, referralNotes?: string | null }>>(queryKeys.referrals())!
    expect(referrals[0]).toMatchObject({ id: 'r-1', referralNotes: 'Fasting' })
    expect(referrals[1]).toMatchObject({ id: 'r-other', referralNotes: 'Keep' })
  })

  it('leaves the caches absent when they are not loaded, and other consults alone', () => {
    const queryClient = newQueryClient()
    updateConsult.optimistic!(amend, queryClient)
    expect(queryClient.getQueryData(queryKeys.consults('visit-1'))).toBeUndefined()
    expect(queryClient.getQueryData(queryKeys.consult('c-1'))).toBeUndefined()

    queryClient.setQueryData(queryKeys.consults('visit-1'), [{ ...saved, id: 'c-9' }])
    updateConsult.optimistic!(amend, queryClient)
    expect(queryClient.getQueryData<typeof saved[]>(queryKeys.consults('visit-1'))![0]!.consultation).toBe('cough')
  })

  it('waits behind a queued create of the same consult and depends on the visit and patient', () => {
    expect(updateConsult.recordIds!(amend)).toEqual(['c-1', 'dx-1', 'dx-new'])
    expect(updateConsult.dependsOn!(amend)).toEqual(['c-1', 'visit-1', 'p-1'])
    expect(updateConsult.baseQueries!(amend)).toEqual([queryKeys.consults('visit-1')])
  })

  it('stores the server response in both caches and keeps the edit-lock flag', async () => {
    const queryClient = newQueryClient()
    queryClient.setQueryData(queryKeys.consults('visit-1'), [saved])
    const { isEditLocked: _omit, ...response } = saved
    await updateConsult.onSuccess!({ ...response, consultation: 'from server' } as never, amend, queryClient)
    expect(queryClient.getQueryData<typeof saved[]>(queryKeys.consults('visit-1'))![0]).toMatchObject({ consultation: 'from server', isEditLocked: false })
    expect(queryClient.getQueryData(queryKeys.consult('c-1'))).toMatchObject({ consultation: 'from server', isEditLocked: false })
  })
})
