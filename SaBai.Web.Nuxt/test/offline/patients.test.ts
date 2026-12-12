import { QueryClient } from '@tanstack/vue-query'
import { describe, expect, it, vi } from 'vitest'
import {
  newRegisterPatientVars,
  newStartVisitVars,
  normalizeTags,
  patientsToPrefetch,
  pendingDisplayId,
  newSetPatientPhotoVars,
  registerPatient,
  setPatientPhoto,
  startVisit,
  updatePatient,
  type PatientDetail,
  type PatientWithLatestVisitItem,
} from '~/offline/mutations/patients'
import { queryKeys } from '~/utils/api'
import { httpError, makeOutbox, networkError } from './helpers'

// Capture the bodies the mutations send instead of calling the API.
const created = vi.hoisted(() => ({
  patient: [] as Array<Record<string, unknown>>,
  visit: [] as Array<Record<string, unknown>>,
  update: [] as Array<Record<string, unknown>>,
  /** Every API call, in order, as `<endpoint> <patient id>`. */
  calls: [] as string[],
  /** Errors the photo and face endpoints throw, one per call, before succeeding. */
  photoErrors: [] as unknown[],
  faceErrors: [] as unknown[],
}))
vi.mock('@sabai/sdk/clients', async (importOriginal) => {
  const actual = await importOriginal<Record<string, unknown>>()
  const fake = (sink: Array<Record<string, unknown>>) => (opts: { body: Record<string, unknown> }) => {
    sink.push(opts.body)
    return { unwrap: async () => ({}) }
  }
  const upload = (name: string, errors: unknown[]) => (opts: { path: { id: string }, body: { image: unknown } }) => ({
    unwrap: async () => {
      created.calls.push(`${name} ${opts.path.id}`)
      if (!(opts.body.image instanceof File)) throw new Error('not a file')
      const error = errors.shift()
      if (error) throw error
      return {}
    },
  })
  return {
    ...actual,
    saBaiAPIEndpointsPatientsCreatePostEndpoint: (opts: { body: Record<string, unknown> }) => {
      created.calls.push(`register ${String(opts.body.id)}`)
      return fake(created.patient)(opts)
    },
    saBaiAPIEndpointsPatientsPhotoPutEndpoint: upload('photo', created.photoErrors),
    saBaiAPIEndpointsPatientsFacesPostEndpoint: upload('face', created.faceErrors),
    saBaiAPIEndpointsVisitsCreatePostEndpoint: fake(created.visit),
    saBaiAPIEndpointsPatientsUpdatePatchEndpoint: fake(created.update),
  }
})

const village = { villageCodeId: 'v1', code: 'PC', name: 'Phnom Chhat', colorHex: '#ff0000' }

const existing: PatientDetail = {
  id: 'p-old',
  name: 'Old Patient',
  identificationNumber: null,
  contactNo: null,
  gender: 'female',
  dateOfBirth: '1980-01-01T00:00:00.000Z',
  drugAllergy: 'None',
  hasPoorCard: false,
  hasBS2Card: false,
  hasSabaiCard: false,
  toGetReport: false,
  villageCodeId: 'v1',
  villageCode: 'PC',
  displayId: 'PC0001',
  filterString: 'pc0001 old patient',
  lastVisitDate: '2026-01-01T00:00:00.000Z',
  lastVisitId: 'visit-old',
  hasPhoto: false,
  hasFace: false,
  tags: [],
}

function seededClient() {
  const qc = new QueryClient()
  qc.setQueryData(queryKeys.patientsList(), { patients: [existing] })
  qc.setQueryData(queryKeys.patientsWithLatestVisit(), {
    patients: [{ ...existing, villageColorHex: '#ff0000', lastVisitJourney: null }],
  })
  qc.setQueryData(queryKeys.tags(), ['Elderly'])
  return qc
}

const fields = {
  name: '  Sok Dara ',
  identificationNumber: '',
  contactNo: '012 345 678',
  gender: 'male' as const,
  dateOfBirth: '1990-05-05T00:00:00.000Z',
  drugAllergy: 'None',
  hasPoorCard: false,
  hasBS2Card: false,
  hasSabaiCard: true,
  tags: ['diabetic', 'Diabetic', ' Elderly '],
}

describe('registerPatient (optimistic)', () => {
  it('shows the new patient in the detail, list, worklist and visits queries', () => {
    const qc = seededClient()
    const vars = newRegisterPatientVars(fields, village)
    registerPatient.optimistic!(vars, qc)

    const detail = qc.getQueryData<PatientDetail>(queryKeys.patient(vars.id))!
    expect(detail.name).toBe('Sok Dara')
    expect(detail.displayId).toBe(pendingDisplayId('PC'))
    expect(detail.lastVisitId).toBe(vars.visitId)
    expect(detail.tags).toEqual(['diabetic', 'Elderly'])

    expect(qc.getQueryData<{ patients: unknown[] }>(queryKeys.patientsList())!.patients).toHaveLength(2)
    const worklist = qc.getQueryData<{ patients: PatientWithLatestVisitItem[] }>(queryKeys.patientsWithLatestVisit())!
    expect(worklist.patients[0]!.id).toBe(vars.id)
    expect(worklist.patients[0]!.lastVisitJourney).toMatchObject({ vitals: false, pharmacyOrders: 0 })

    const visits = qc.getQueryData<{ visits: Array<{ id: string, patientId: string, villageName: string }> }>(queryKeys.patientVisits(vars.id))!
    expect(visits.visits).toEqual([expect.objectContaining({ id: vars.visitId, patientId: vars.id, villageName: 'Phnom Chhat' })])
    expect(qc.getQueryData<string[]>(queryKeys.tags())).toEqual(['diabetic', 'Elderly'])
  })

  it('registers without an identification number (blank or spaces become none)', () => {
    for (const blank of ['', '   ']) {
      const qc = seededClient()
      const vars = newRegisterPatientVars({ ...fields, identificationNumber: blank }, village)
      registerPatient.optimistic!(vars, qc)
      expect(qc.getQueryData<PatientDetail>(queryKeys.patient(vars.id))!.identificationNumber).toBeNull()
    }
  })

  it('is idempotent', () => {
    const qc = seededClient()
    const vars = newRegisterPatientVars(fields, village)
    registerPatient.optimistic!(vars, qc)
    const once = JSON.stringify([...qc.getQueryCache().getAll()].map(q => [q.queryKey, q.state.data]))
    registerPatient.optimistic!(vars, qc)
    expect(JSON.stringify([...qc.getQueryCache().getAll()].map(q => [q.queryKey, q.state.data]))).toBe(once)
  })

  it('works when no query is cached yet', () => {
    const qc = new QueryClient()
    const vars = newRegisterPatientVars(fields, village)
    registerPatient.optimistic!(vars, qc)
    expect(qc.getQueryData(queryKeys.patient(vars.id))).toBeDefined()
    expect(qc.getQueryData(queryKeys.patientsList())).toBeUndefined()
  })

  it('lists every id it creates so later writes stay behind it', () => {
    const vars = newRegisterPatientVars(fields, village, { temperature: 36.5 })
    expect(registerPatient.recordIds!(vars)).toEqual([vars.id, vars.visitId, vars.vitalsId])
  })
})

// A 1×1 PNG, as the webcam gives a data URL.
const photo = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII='

describe('setPatientPhoto', () => {
  it('queued behind an offline registration, the photo and face are sent after the patient once the device syncs', async () => {
    created.calls.length = 0
    const { outbox, queryClient } = makeOutbox([registerPatient, setPatientPhoto])
    const vars = newRegisterPatientVars(fields, village)
    await outbox.enqueue(registerPatient, vars)
    await outbox.enqueue(setPatientPhoto, newSetPatientPhotoVars(vars.id, vars.name, photo))
    expect(outbox.getItems().map(item => item.label)).toEqual(['Register patient Sok Dara', 'Photo of Sok Dara'])
    // The photo is kept with the queued write (IndexedDB stores the data URL as it is).
    expect((outbox.getItems()[1]!.vars as { image: string }).image).toBe(photo)

    const invalidate = vi.spyOn(queryClient, 'invalidateQueries')
    expect(await outbox.replay()).toEqual({ sent: 2, failed: 0 })
    expect(created.calls).toEqual([`register ${vars.id}`, `photo ${vars.id}`, `face ${vars.id}`])
    expect(invalidate).toHaveBeenCalledWith({ queryKey: queryKeys.patientPhoto(vars.id) })
  })

  it('a dropped connection keeps the photo queued for the next sync', async () => {
    created.calls.length = 0
    const { outbox } = makeOutbox([setPatientPhoto])
    await outbox.enqueue(setPatientPhoto, newSetPatientPhotoVars('p-1', 'Sok Dara', photo))
    created.photoErrors.push(networkError())
    expect(await outbox.replay()).toMatchObject({ sent: 0, stopped: 'network' })
    expect(outbox.getItems()).toHaveLength(1)
    expect(await outbox.replay()).toEqual({ sent: 1, failed: 0 })
    expect(outbox.getItems()).toHaveLength(0)
  })

  it('a face the server will not enrol (no consent) keeps the photo and does not fail the write', async () => {
    created.faceErrors.push(httpError(403, 'No face recognition consent.'))
    const result = await setPatientPhoto.send(newSetPatientPhotoVars('p-1', 'Sok Dara', photo), { queryClient: new QueryClient(), headers: {}, replay: true })
    expect(result).toEqual({ enrolled: false, reason: 'No face recognition consent.' })
  })

  it('waits behind a refused registration of its patient', () => {
    const vars = newSetPatientPhotoVars('p-1', ' Sok Dara ', photo)
    expect(setPatientPhoto.dependsOn!(vars)).toEqual(['p-1'])
    expect(setPatientPhoto.recordIds!(vars)).toEqual([vars.id])
    expect(setPatientPhoto.describe(vars)).toBe('Photo of Sok Dara')
  })

  it('shows the photo on this device while it is queued, the same Blob each time it is re-applied', () => {
    const qc = seededClient()
    const reg = newRegisterPatientVars(fields, village)
    registerPatient.optimistic!(reg, qc)
    const vars = newSetPatientPhotoVars(reg.id, reg.name, photo)
    setPatientPhoto.optimistic!(vars, qc)

    expect(qc.getQueryData<PatientDetail>(queryKeys.patient(reg.id))!.hasPhoto).toBe(true)
    const worklist = qc.getQueryData<{ patients: PatientWithLatestVisitItem[] }>(queryKeys.patientsWithLatestVisit())!
    expect(worklist.patients[0]!.hasPhoto).toBe(true)
    const thumb = qc.getQueryData<Blob>([...queryKeys.patientPhoto(reg.id), 'thumb'])!
    expect(thumb).toBeInstanceOf(Blob)
    expect(thumb.type).toBe('image/png')
    expect(qc.getQueryData([...queryKeys.patientPhoto(reg.id), 'full'])).toBe(thumb)

    setPatientPhoto.optimistic!(vars, qc)
    expect(qc.getQueryData([...queryKeys.patientPhoto(reg.id), 'thumb'])).toBe(thumb)
  })
})

describe('startVisit (optimistic)', () => {
  it('adds the visit and makes it the latest', () => {
    const qc = seededClient()
    const vars = newStartVisitVars('p-old', 'Old Patient', village)
    startVisit.optimistic!(vars, qc)
    const visits = qc.getQueryData<{ visits: Array<{ id: string }> }>(queryKeys.patientVisits('p-old'))!
    expect(visits.visits.map(v => v.id)).toEqual([vars.id])
    expect(qc.getQueryData<PatientDetail>(queryKeys.patient('p-old'))).toBeUndefined()
    const worklist = qc.getQueryData<{ patients: PatientWithLatestVisitItem[] }>(queryKeys.patientsWithLatestVisit())!
    expect(worklist.patients[0]).toMatchObject({ id: 'p-old', lastVisitId: vars.id })
    startVisit.optimistic!(vars, qc)
    expect(qc.getQueryData<{ visits: unknown[] }>(queryKeys.patientVisits('p-old'))!.visits).toHaveLength(1)
  })
})

describe('registration remarks', () => {
  it('registration: the optimistic first visit carries trimmed remarks, blank becomes null', () => {
    const qc = seededClient()
    const vars = newRegisterPatientVars(fields, village, undefined, '  Walked 5 km  ')
    expect(vars.registrationRemarks).toBe('Walked 5 km')
    registerPatient.optimistic!(vars, qc)
    const visits = qc.getQueryData<{ visits: Array<{ registrationRemarks?: string | null }> }>(queryKeys.patientVisits(vars.id))!
    expect(visits.visits[0]!.registrationRemarks).toBe('Walked 5 km')

    const blank = newRegisterPatientVars(fields, village, undefined, '   ')
    expect(blank.registrationRemarks).toBeNull()
  })

  it('registration: sent in the create body, omitted when blank or missing from an older queued write', async () => {
    const ctx = { headers: {}, replay: false }
    await registerPatient.send(newRegisterPatientVars(fields, village, undefined, ' Walked 5 km '), ctx)
    expect(created.patient.at(-1)).toMatchObject({ registrationRemarks: 'Walked 5 km' })
    await registerPatient.send(newRegisterPatientVars(fields, village, undefined, '  '), ctx)
    expect(created.patient.at(-1)!.registrationRemarks).toBeUndefined()
    const { registrationRemarks: _drop, ...legacy } = newRegisterPatientVars(fields, village)
    await registerPatient.send(legacy, ctx)
    expect(created.patient.at(-1)!.registrationRemarks).toBeUndefined()
  })

  it('start visit: sent in the create body, omitted when blank, also on replay', async () => {
    await startVisit.send(newStartVisitVars('p-old', 'Old Patient', village, ' Fever '), { headers: {}, replay: true })
    expect(created.visit.at(-1)).toMatchObject({ patientId: 'p-old', registrationRemarks: 'Fever' })
    await startVisit.send(newStartVisitVars('p-old', 'Old Patient', village, ''), { headers: {}, replay: false })
    expect(created.visit.at(-1)!.registrationRemarks).toBeUndefined()
  })

  it('start visit: the optimistic visit carries the remarks', () => {
    const qc = seededClient()
    const vars = newStartVisitVars('p-old', 'Old Patient', village, ' Follow-up for fever ')
    expect(vars.registrationRemarks).toBe('Follow-up for fever')
    startVisit.optimistic!(vars, qc)
    const visits = qc.getQueryData<{ visits: Array<{ id: string, registrationRemarks?: string | null }> }>(queryKeys.patientVisits('p-old'))!
    expect(visits.visits[0]).toMatchObject({ id: vars.id, registrationRemarks: 'Follow-up for fever' })
  })

  it('start visit: no remarks gives null, and a queued write without the field still works', () => {
    const qc = seededClient()
    const vars = newStartVisitVars('p-old', 'Old Patient', village)
    expect(vars.registrationRemarks).toBeNull()
    const { registrationRemarks: _drop, ...legacy } = vars
    startVisit.optimistic!(legacy, qc)
    const visits = qc.getQueryData<{ visits: Array<{ registrationRemarks?: string | null }> }>(queryKeys.patientVisits('p-old'))!
    expect(visits.visits[0]!.registrationRemarks).toBeNull()
  })
})

describe('updatePatient (optimistic)', () => {
  it('edits the patient everywhere it is cached without touching the input', () => {
    const qc = seededClient()
    qc.setQueryData(queryKeys.patient('p-old'), existing)
    const before = structuredClone(existing)
    updatePatient.optimistic!({ ...fields, id: 'p-old', name: 'New Name', tags: ['Fresh'] }, qc)
    expect(existing).toEqual(before)
    expect(qc.getQueryData<PatientDetail>(queryKeys.patient('p-old'))).toMatchObject({ name: 'New Name', tags: ['Fresh'], gender: 'male', contactNo: '012 345 678' })
    expect(qc.getQueryData<{ patients: PatientDetail[] }>(queryKeys.patientsList())!.patients[0]!.name).toBe('New Name')
    expect(qc.getQueryData<string[]>(queryKeys.tags())).toEqual(['Elderly', 'Fresh'])
  })
})

describe('updatePatient registration fields (#528)', () => {
  const ctx = { headers: {}, replay: false }

  it('sends the changed registration fields with the patient fields', async () => {
    await updatePatient.send({ ...fields, id: 'p-old', registration: { registrationRemarks: 'Walked', pallor: true, menarche: true, menarcheAge: 12 } }, ctx)
    expect(created.update.at(-1)).toMatchObject({ name: '  Sok Dara ', registrationRemarks: 'Walked', pallor: true, menarche: true, menarcheAge: 12 })
  })

  it('a write queued before the fields existed sends none of them', async () => {
    await updatePatient.send({ ...fields, id: 'p-old' }, ctx)
    const body = created.update.at(-1)!
    for (const key of ['registrationRemarks', 'scoliosis', 'pallor', 'voiceChange', 'menarche', 'thelarche', 'pubarche'])
      expect(body).not.toHaveProperty(key)
  })

  it('shows them on the cached patient at once; "no" clears the age, blank text clears the remarks', () => {
    const qc = seededClient()
    qc.setQueryData(queryKeys.patient('p-old'), { ...existing, registrationRemarks: 'old', menarche: true, menarcheAge: 11 })
    updatePatient.optimistic!({ ...fields, id: 'p-old', registration: { scoliosis: 'Mild', menarche: false, registrationRemarks: ' ' } }, qc)
    expect(qc.getQueryData<PatientDetail>(queryKeys.patient('p-old'))).toMatchObject({ scoliosis: 'Mild', menarche: false, menarcheAge: null, registrationRemarks: null })
    // Not on the list rows, which do not carry them.
    expect(qc.getQueryData<{ patients: Array<Record<string, unknown>> }>(queryKeys.patientsList())!.patients[0]).not.toHaveProperty('scoliosis')
  })

  it('without registration fields the cached ones are left alone', () => {
    const qc = seededClient()
    qc.setQueryData(queryKeys.patient('p-old'), { ...existing, registrationRemarks: 'keep' })
    updatePatient.optimistic!({ ...fields, id: 'p-old' }, qc)
    expect(qc.getQueryData<PatientDetail>(queryKeys.patient('p-old'))!.registrationRemarks).toBe('keep')
  })
})

describe('patientsToPrefetch', () => {
  const now = new Date('2026-11-14T12:00:00Z').getTime()
  const hoursAgo = (h: number) => new Date(now - h * 3600_000).toISOString()
  it('takes patients with a visit in the last day, newest first, up to the limit', () => {
    const patients = [
      { id: 'old', lastVisitDate: hoursAgo(30) },
      { id: 'none', lastVisitDate: null },
      { id: 'a', lastVisitDate: hoursAgo(5) },
      { id: 'b', lastVisitDate: hoursAgo(1) },
      { id: 'c', lastVisitDate: hoursAgo(10) },
    ]
    expect(patientsToPrefetch(patients, now)).toEqual(['b', 'a', 'c'])
    expect(patientsToPrefetch(patients, now, 2)).toEqual(['b', 'a'])
  })
})

describe('normalizeTags', () => {
  it('trims, drops blanks and duplicates (ignoring case) and sorts', () => {
    expect(normalizeTags([' b', 'A', 'a', '', '  '])).toEqual(['A', 'b'])
  })
})
