import type { QueryClient } from '@tanstack/vue-query'
import {
  saBaiAPIEndpointsAuthUsersListGetEndpoint,
  saBaiAPIEndpointsPatientsConsentsPostEndpoint,
  saBaiAPIEndpointsPatientsCreatePostEndpoint,
  saBaiAPIEndpointsPatientsDisclosuresPostEndpoint,
  saBaiAPIEndpointsPatientsGetEndpoint,
  saBaiAPIEndpointsPatientsListGetEndpoint,
  saBaiAPIEndpointsPatientsUpdatePatchEndpoint,
  saBaiAPIEndpointsPatientsVisitsGetEndpoint,
  saBaiAPIEndpointsPatientsWithLatestVisitGetEndpoint,
  saBaiAPIEndpointsTagsListGetEndpoint,
  saBaiAPIEndpointsVisitsCreatePostEndpoint,
} from '@sabai/sdk/clients'
import type {
  SaBaiAPIDomainConsentTypeKey,
  SaBaiAPIEndpointsPatientsCreatePostResponse,
  SaBaiAPIEndpointsPatientsCreatePostVitalsRequest,
  SaBaiAPIEndpointsPatientsGetResponse,
  SaBaiAPIEndpointsPatientsListGetItem,
  SaBaiAPIEndpointsPatientsUpdatePatchResponse,
  SaBaiAPIEndpointsPatientsVisitJourney,
  SaBaiAPIEndpointsPatientsVisitsGetItem,
  SaBaiAPIEndpointsPatientsVisitsGetResponse,
  SaBaiAPIEndpointsPatientsWithLatestVisitGetItem,
  SaBaiAPIEndpointsVisitsCreatePostResponse,
} from '@sabai/sdk/types'
import { defineOfflineMutation, requestOptions } from '~/offline/defineOfflineMutation'
import { CLINIC_STAFF_ROLES, registerOfflinePrefetch } from '~/offline/prefetch'
import { apiConfig, imageDataUrlToBlob, queryKeys } from '~/utils/api'
import { setPatientPhotoAndFace, type FaceEnrollmentResult } from '~/utils/patientEnrollment'
import type { PatientRegistrationRecord, RegistrationFields } from '~/utils/patientRegistration'
import { normalizeRegistrationRemarks } from '~/utils/registrationRemarks'
import { uuidv7 } from '~/utils/uuid'

/**
 * Patients, visits and registration: reads, offline-capable writes and the
 * offline download.
 *
 * A patient or visit created on this device gets its client id and an
 * optimistic copy in every query a following screen reads: the patient detail,
 * the patient list, the station worklist (latest visit) and the patient's
 * visits. That is what lets a patient registered without a connection be
 * opened at the next station on the same device.
 */

/** Registration fields kept on the patient's earliest visit (#528). Optional: patients cached before they existed lack them. */
type PatientRegistrationKeys = keyof PatientRegistrationRecord
export type PatientDetail =
  & Omit<SaBaiAPIEndpointsPatientsGetResponse, PatientRegistrationKeys>
  & Partial<Pick<SaBaiAPIEndpointsPatientsGetResponse, PatientRegistrationKeys>>
  & { tags?: string[] }
export type PatientListItem = SaBaiAPIEndpointsPatientsListGetItem & { tags?: string[] }
export type PatientWithLatestVisitItem = SaBaiAPIEndpointsPatientsWithLatestVisitGetItem & { tags?: string[] }
/** `registrationRemarks` is optional: visits cached before the field existed lack it. */
export type PatientVisit = Omit<SaBaiAPIEndpointsPatientsVisitsGetItem, 'registrationRemarks'> & { registrationRemarks?: string | null }
export type PatientVisitJourney = SaBaiAPIEndpointsPatientsVisitJourney

type PatientsList = { patients: PatientListItem[] }
type PatientsWithLatestVisit = { patients: PatientWithLatestVisitItem[] }
type PatientVisits = Omit<SaBaiAPIEndpointsPatientsVisitsGetResponse, 'visits'> & { visits: PatientVisit[] }

/** Card number shown for a patient the server has not numbered yet. */
const PENDING_CARD_NUMBER = 'NEW'

// ── Reads ────────────────────────────────────────────────────────────────

export function fetchPatientsList(signal?: AbortSignal) {
  return saBaiAPIEndpointsPatientsListGetEndpoint({ ...apiConfig, signal })
    .unwrap()
    .then(x => x as PatientsList)
}

export function fetchPatientsWithLatestVisit(signal?: AbortSignal) {
  return saBaiAPIEndpointsPatientsWithLatestVisitGetEndpoint({ ...apiConfig, signal })
    .unwrap()
    .then(x => x as PatientsWithLatestVisit)
}

export function fetchPatient(id: string, signal?: AbortSignal) {
  return saBaiAPIEndpointsPatientsGetEndpoint({ ...apiConfig, path: { id }, signal })
    .unwrap()
    .then(x => x as PatientDetail)
}

export function fetchPatientVisits(id: string, signal?: AbortSignal) {
  return saBaiAPIEndpointsPatientsVisitsGetEndpoint({ ...apiConfig, path: { patientId: id }, signal }).unwrap()
}

export function fetchTags(signal?: AbortSignal) {
  return saBaiAPIEndpointsTagsListGetEndpoint({ ...apiConfig, signal })
    .unwrap()
    .then(x => [...x.tags])
}

export function fetchStaffUsers(signal?: AbortSignal) {
  return saBaiAPIEndpointsAuthUsersListGetEndpoint({ ...apiConfig, signal }).unwrap()
}

/** How many patients' records are downloaded for offline use, newest visit first. */
export const PREFETCH_PATIENT_LIMIT = 150
const PREFETCH_WINDOW_MS = 24 * 60 * 60 * 1000
const PREFETCH_CONCURRENCY = 4

/**
 * The patients to download in full for offline use: those whose latest visit
 * is within the last day (a rolling window, so a clinic running past midnight
 * is covered), most recent first and at most `limit`.
 */
export function patientsToPrefetch(
  patients: readonly Pick<PatientWithLatestVisitItem, 'id' | 'lastVisitDate'>[],
  now = Date.now(),
  limit = PREFETCH_PATIENT_LIMIT,
): string[] {
  return patients
    .filter(p => p.lastVisitDate && now - new Date(p.lastVisitDate).getTime() < PREFETCH_WINDOW_MS)
    .sort((a, b) => new Date(b.lastVisitDate!).getTime() - new Date(a.lastVisitDate!).getTime())
    .slice(0, limit)
    .map(p => p.id)
}

/** Runs `fetchOne` for each of the recently seen patients, a few at a time; throws if any failed. */
async function prefetchRecentPatients(queryClient: QueryClient, what: string, fetchOne: (id: string) => Promise<unknown>) {
  const latest = await queryClient.ensureQueryData({
    queryKey: queryKeys.patientsWithLatestVisit(),
    queryFn: ({ signal }) => fetchPatientsWithLatestVisit(signal),
  })
  const queue = patientsToPrefetch(latest.patients)
  let failures = 0
  async function worker() {
    for (let id = queue.shift(); id; id = queue.shift()) {
      try {
        await fetchOne(id)
      }
      catch {
        failures++
      }
    }
  }
  await Promise.all(Array.from({ length: PREFETCH_CONCURRENCY }, worker))
  if (failures > 0) throw new Error(`Couldn't download ${what} for ${failures} patient${failures === 1 ? '' : 's'}.`)
}

registerOfflinePrefetch('patients', async (queryClient) => {
  await Promise.all([
    queryClient.fetchQuery({ queryKey: queryKeys.patientsList(), queryFn: ({ signal }) => fetchPatientsList(signal) }),
    queryClient.fetchQuery({ queryKey: queryKeys.patientsWithLatestVisit(), queryFn: ({ signal }) => fetchPatientsWithLatestVisit(signal) }),
    queryClient.fetchQuery({ queryKey: queryKeys.tags(), queryFn: ({ signal }) => fetchTags(signal) }),
  ])
  await prefetchRecentPatients(queryClient, 'records', id =>
    queryClient.fetchQuery({ queryKey: queryKeys.patient(id), queryFn: ({ signal }) => fetchPatient(id, signal) }))
})

// Visits (with their station journey) are clinical: not for the referral desk.
registerOfflinePrefetch('patient-visits', queryClient =>
  prefetchRecentPatients(queryClient, 'visit lists', id =>
    queryClient.fetchQuery({ queryKey: queryKeys.patientVisits(id), queryFn: ({ signal }) => fetchPatientVisits(id, signal) })),
{ roles: CLINIC_STAFF_ROLES })

// Staff names for the referral "PN member" picker.
registerOfflinePrefetch('staff-users', async (queryClient) => {
  await queryClient.fetchQuery({ queryKey: queryKeys.staffUsers(), queryFn: ({ signal }) => fetchStaffUsers(signal).then(x => x.users) })
})

// ── Cache edits ──────────────────────────────────────────────────────────

/** Case-insensitively unique, trimmed, sorted like the API returns them. */
export function normalizeTags(tags: readonly string[] | undefined): string[] {
  const seen = new Set<string>()
  const out: string[] = []
  for (const raw of tags ?? []) {
    const name = raw?.trim()
    if (!name) continue
    const key = name.toUpperCase()
    if (seen.has(key)) continue
    seen.add(key)
    out.push(name)
  }
  return out.sort((a, b) => a.localeCompare(b, undefined, { sensitivity: 'base' }))
}

function compact(value: string | null | undefined) {
  const trimmed = value?.trim()
  return trimmed ? trimmed : null
}

/** Card code of a patient: the village code and the card number, or "NEW" until the server numbers it. */
export function pendingDisplayId(villageCode: string | null | undefined): string {
  return `${villageCode ?? ''}${PENDING_CARD_NUMBER}`
}

function filterStringOf(displayId: string, patient: { name: string, contactNo: string | null, identificationNumber: string | null }, tags: readonly string[]) {
  return `${displayId} ${patient.name} ${patient.identificationNumber ?? ''} ${patient.contactNo ?? ''} ${tags.join(' ')}`.toLowerCase()
}

export const blankJourney = (): PatientVisitJourney => ({
  vitals: false,
  vision: false,
  consult: false,
  dental: false,
  dentalReferred: false,
  pharmacyOrders: 0,
  pharmacyPending: 0,
  vitalsAt: null,
  visionAt: null,
  consultAt: null,
  dentalAt: null,
  pharmacyAt: null,
  abandoned: false,
})

function sortVisits(visits: PatientVisit[]): PatientVisit[] {
  return [...visits].sort((a, b) =>
    new Date(b.date).getTime() - new Date(a.date).getTime() || b.id.localeCompare(a.id))
}

/**
 * Puts `visit` into the patient's cached visits (newest first). When the
 * patient's visits are not cached, `create` starts the list with this visit.
 */
function upsertVisit(queryClient: QueryClient, visit: PatientVisit, create = false) {
  queryClient.setQueryData<PatientVisits | undefined>(queryKeys.patientVisits(visit.patientId), (old) => {
    if (!old && !create) return old
    const others = (old?.visits ?? []).filter(v => v.id !== visit.id)
    const existing = old?.visits.find(v => v.id === visit.id)
    // A visit the server already counted keeps its journey.
    return { ...old, visits: sortVisits([{ ...visit, journey: existing?.journey ?? visit.journey }, ...others]) }
  })
}

type PatientRow = PatientListItem | PatientWithLatestVisitItem | PatientDetail

/** Merges `patch` into the patient `id` in the detail, list and station worklist caches. */
function patchPatient(queryClient: QueryClient, id: string, patch: (row: PatientRow) => Partial<PatientRow>) {
  queryClient.setQueryData<PatientDetail | undefined>(queryKeys.patient(id), old => old && { ...old, ...patch(old) } as PatientDetail)
  queryClient.setQueryData<PatientsList | undefined>(queryKeys.patientsList(), old =>
    old && { ...old, patients: old.patients.map(p => (p.id === id ? { ...p, ...patch(p) } as PatientListItem : p)) })
  queryClient.setQueryData<PatientsWithLatestVisit | undefined>(queryKeys.patientsWithLatestVisit(), old =>
    old && { ...old, patients: old.patients.map(p => (p.id === id ? { ...p, ...patch(p) } as PatientWithLatestVisitItem : p)) })
}

/** Adds the patient to the cached list (oldest id first) and the worklist (newest visit first), replacing the same id. */
function insertPatient(queryClient: QueryClient, detail: PatientDetail, villageColorHex: string | null, journey: PatientVisitJourney | null) {
  queryClient.setQueryData<PatientDetail>(queryKeys.patient(detail.id), detail)
  queryClient.setQueryData<PatientsList | undefined>(queryKeys.patientsList(), (old) => {
    if (!old) return old
    const item: PatientListItem = { ...detail }
    const exists = old.patients.some(p => p.id === detail.id)
    return { ...old, patients: exists ? old.patients.map(p => (p.id === detail.id ? item : p)) : [...old.patients, item] }
  })
  queryClient.setQueryData<PatientsWithLatestVisit | undefined>(queryKeys.patientsWithLatestVisit(), (old) => {
    if (!old) return old
    const item: PatientWithLatestVisitItem = { ...detail, villageColorHex, lastVisitJourney: journey }
    return { ...old, patients: [item, ...old.patients.filter(p => p.id !== detail.id)] }
  })
}

/** Moves the patient to the front of the worklist with `visit` as their latest visit. */
function setLatestVisit(queryClient: QueryClient, patientId: string, visit: PatientVisit) {
  const latest = { lastVisitId: visit.id, lastVisitDate: visit.date }
  queryClient.setQueryData<PatientDetail | undefined>(queryKeys.patient(patientId), old => old && { ...old, ...latest })
  queryClient.setQueryData<PatientsList | undefined>(queryKeys.patientsList(), old =>
    old && { ...old, patients: old.patients.map(p => (p.id === patientId ? { ...p, ...latest } : p)) })
  queryClient.setQueryData<PatientsWithLatestVisit | undefined>(queryKeys.patientsWithLatestVisit(), (old) => {
    const current = old?.patients.find(p => p.id === patientId)
    if (!old || !current) return old
    // Never replace a newer latest visit (e.g. the server's) with an older one.
    if (current.lastVisitDate && new Date(current.lastVisitDate) > new Date(visit.date)) return old
    const updated: PatientWithLatestVisitItem = {
      ...current,
      ...latest,
      villageColorHex: visit.villageColorHex,
      lastVisitJourney: current.lastVisitId === visit.id ? current.lastVisitJourney : visit.journey,
    }
    return { ...old, patients: [updated, ...old.patients.filter(p => p.id !== patientId)] }
  })
}

/** Takes a patient that was never sent off every cached list (discarding their registration). */
function removePatient(queryClient: QueryClient, id: string) {
  queryClient.removeQueries({ queryKey: queryKeys.patient(id), exact: true })
  queryClient.removeQueries({ queryKey: queryKeys.patientVisits(id), exact: true })
  queryClient.setQueryData<PatientsList | undefined>(queryKeys.patientsList(), old =>
    old && { ...old, patients: old.patients.filter(p => p.id !== id) })
  queryClient.setQueryData<PatientsWithLatestVisit | undefined>(queryKeys.patientsWithLatestVisit(), old =>
    old && { ...old, patients: old.patients.filter(p => p.id !== id) })
}

function addTagsToCache(queryClient: QueryClient, tags: readonly string[]) {
  if (tags.length === 0) return
  queryClient.setQueryData<string[] | undefined>(queryKeys.tags(), old => old && normalizeTags([...old, ...tags]))
}

// ── Register a patient (patient + first visit) ───────────────────────────

export interface PatientFields {
  name: string
  identificationNumber: string
  contactNo: string
  gender: 'male' | 'female'
  /** ISO date-time. */
  dateOfBirth: string
  drugAllergy: string
  hasPoorCard: boolean
  hasBS2Card: boolean
  hasSabaiCard: boolean
  tags: string[]
}

/** The village a visit is recorded in; kept in the vars so the optimistic copy needs no lookup. */
export interface VisitVillage {
  villageCodeId: string
  code: string
  name: string
  colorHex: string
}

export interface RegisterPatientVars extends PatientFields {
  /** Client-chosen ids, sent so a replayed registration is recognised. */
  id: string
  visitId: string
  vitalsId?: string
  village: VisitVillage
  vitals?: SaBaiAPIEndpointsPatientsCreatePostVitalsRequest
  /** ISO time the registration was made (the optimistic visit date). */
  registeredAt: string
  /** Optional notes from registration, stored on the first visit. Absent in writes queued before the field existed. */
  registrationRemarks?: string | null
}

export function newRegisterPatientVars(fields: PatientFields, village: VisitVillage, vitals?: SaBaiAPIEndpointsPatientsCreatePostVitalsRequest, registrationRemarks?: string | null): RegisterPatientVars {
  return {
    ...fields,
    id: uuidv7(),
    visitId: uuidv7(),
    vitalsId: vitals ? uuidv7() : undefined,
    village,
    vitals,
    registeredAt: new Date().toISOString(),
    registrationRemarks: normalizeRegistrationRemarks(registrationRemarks),
  }
}

function optimisticPatient(vars: RegisterPatientVars): { detail: PatientDetail, visit: PatientVisit } {
  const tags = normalizeTags(vars.tags)
  const identificationNumber = compact(vars.identificationNumber)
  const contactNo = compact(vars.contactNo)
  const name = vars.name.trim()
  const displayId = pendingDisplayId(vars.village.code)
  const detail: PatientDetail = {
    id: vars.id,
    name,
    identificationNumber,
    contactNo,
    gender: vars.gender,
    dateOfBirth: vars.dateOfBirth,
    drugAllergy: vars.drugAllergy.trim(),
    hasPoorCard: vars.hasPoorCard,
    hasBS2Card: vars.hasBS2Card,
    hasSabaiCard: vars.hasSabaiCard,
    toGetReport: false,
    villageCodeId: vars.village.villageCodeId,
    villageCode: vars.village.code,
    displayId,
    filterString: filterStringOf(displayId, { name, contactNo, identificationNumber }, tags),
    lastVisitDate: vars.registeredAt,
    lastVisitId: vars.visitId,
    hasPhoto: false,
    hasFace: false,
    tags,
  }
  const visit: PatientVisit = {
    id: vars.visitId,
    date: vars.registeredAt,
    patientId: vars.id,
    patientName: name,
    villageCodeId: vars.village.villageCodeId,
    villageCode: vars.village.code,
    villageName: vars.village.name,
    villageColorHex: vars.village.colorHex,
    status: 'started',
    journey: blankJourney(),
    registrationRemarks: normalizeRegistrationRemarks(vars.registrationRemarks),
  }
  return { detail, visit }
}

function applyRegistration(vars: RegisterPatientVars, queryClient: QueryClient) {
  const { detail, visit } = optimisticPatient(vars)
  insertPatient(queryClient, detail, visit.villageColorHex, visit.journey)
  upsertVisit(queryClient, visit, true)
  addTagsToCache(queryClient, detail.tags ?? [])
}

/** The server's numbered patient replaces the optimistic one (it keeps the same id). */
function applyRegistered(queryClient: QueryClient, response: SaBaiAPIEndpointsPatientsCreatePostResponse) {
  const { visitId: _visitId, vitalsId: _vitalsId, ...patient } = response
  patchPatient(queryClient, response.id, () => patient)
}

export const registerPatient = defineOfflineMutation({
  key: 'patients.register',
  creates: true,
  describe: (vars: RegisterPatientVars) => `Register patient ${vars.name.trim()}`,
  recordIds: vars => [vars.id, vars.visitId, ...(vars.vitalsId ? [vars.vitalsId] : [])],
  // The village may have been created on this device too.
  dependsOn: vars => [vars.village.villageCodeId],
  send: (vars, ctx) =>
    saBaiAPIEndpointsPatientsCreatePostEndpoint({
      ...apiConfig,
      ...requestOptions(ctx),
      body: {
        id: vars.id,
        visitId: vars.visitId,
        vitalsId: vars.vitalsId,
        name: vars.name,
        identificationNumber: vars.identificationNumber,
        contactNo: vars.contactNo,
        gender: vars.gender,
        dateOfBirth: vars.dateOfBirth,
        drugAllergy: vars.drugAllergy,
        hasPoorCard: vars.hasPoorCard,
        hasBS2Card: vars.hasBS2Card,
        hasSabaiCard: vars.hasSabaiCard,
        toGetReport: false,
        villageCodeId: vars.village.villageCodeId,
        tags: vars.tags,
        vitals: vars.vitals,
        registrationRemarks: normalizeRegistrationRemarks(vars.registrationRemarks) ?? undefined,
      },
    }).unwrap(),
  optimistic: applyRegistration,
  revert: (vars, queryClient) => removePatient(queryClient, vars.id),
  onSuccess: async (result, _vars, queryClient) => {
    applyRegistered(queryClient, result)
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: queryKeys.patients() }),
      queryClient.invalidateQueries({ queryKey: queryKeys.tags() }),
    ])
  },
})

// ── Edit a patient ───────────────────────────────────────────────────────

export interface UpdatePatientVars extends PatientFields {
  id: string
  /**
   * Registration fields that changed (remarks, scoliosis, pallor, puberty), applied by the API to the
   * patient's earliest visit (409 when there is none). Absent in writes queued before they existed.
   */
  registration?: RegistrationFields
}

function applyUpdate(vars: UpdatePatientVars, queryClient: QueryClient) {
  const tags = normalizeTags(vars.tags)
  patchPatient(queryClient, vars.id, (row) => {
    const name = vars.name.trim()
    const identificationNumber = compact(vars.identificationNumber)
    const contactNo = compact(vars.contactNo)
    return {
      name,
      identificationNumber,
      contactNo,
      gender: vars.gender,
      dateOfBirth: vars.dateOfBirth,
      drugAllergy: vars.drugAllergy.trim() || 'None',
      hasPoorCard: vars.hasPoorCard,
      hasBS2Card: vars.hasBS2Card,
      hasSabaiCard: vars.hasSabaiCard,
      tags,
      filterString: filterStringOf(row.displayId, { name, contactNo, identificationNumber }, tags),
    }
  })
  // The name is repeated on each of the patient's visits.
  queryClient.setQueryData<PatientVisits | undefined>(queryKeys.patientVisits(vars.id), old =>
    old && { ...old, visits: old.visits.map(v => ({ ...v, patientName: vars.name.trim() })) })
  addTagsToCache(queryClient, tags)
  if (vars.registration) {
    const registration = vars.registration
    queryClient.setQueryData<PatientDetail | undefined>(queryKeys.patient(vars.id), old =>
      old && { ...old, ...registrationPatch(registration) })
  }
}

/** The patient fields a registration edit sets; blank text reads as none, as on the server. */
function registrationPatch(registration: RegistrationFields): Partial<PatientDetail> {
  const patch: Partial<PatientDetail> = {}
  for (const [key, value] of Object.entries(registration)) {
    if (value === undefined) continue
    ;(patch as Record<string, unknown>)[key] = typeof value === 'string' ? (value.trim() || null) : value
  }
  // An age belongs to a milestone that is "yes": answering "no" clears it.
  for (const sign of ['voiceChange', 'pubarche', 'menarche', 'thelarche'] as const) {
    if (registration[sign] === false) (patch as Record<string, unknown>)[`${sign}Age`] = null
  }
  return patch
}

export const updatePatient = defineOfflineMutation({
  key: 'patients.update',
  describe: (vars: UpdatePatientVars) => `Edit patient ${vars.name.trim()}`,
  recordIds: vars => [vars.id],
  // The details form shows the patient record.
  baseQueries: vars => [queryKeys.patient(vars.id)],
  send: (vars, ctx) =>
    saBaiAPIEndpointsPatientsUpdatePatchEndpoint({
      ...apiConfig,
      ...requestOptions(ctx),
      path: { id: vars.id },
      body: {
        name: vars.name,
        identificationNumber: vars.identificationNumber,
        contactNo: vars.contactNo,
        gender: vars.gender,
        dateOfBirth: vars.dateOfBirth,
        drugAllergy: vars.drugAllergy,
        hasPoorCard: vars.hasPoorCard,
        hasBS2Card: vars.hasBS2Card,
        hasSabaiCard: vars.hasSabaiCard,
        tags: vars.tags,
        ...vars.registration,
      },
    }).unwrap(),
  optimistic: applyUpdate,
  onSuccess: async (result: SaBaiAPIEndpointsPatientsUpdatePatchResponse, vars, queryClient) => {
    patchPatient(queryClient, vars.id, () => result)
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: queryKeys.patients() }),
      queryClient.invalidateQueries({ queryKey: queryKeys.tags() }),
      // Scoliosis, pallor and puberty live on the earliest visit's vitals records, which the vitals form reads
      // (the visits list, with the remarks, is under `patients()`).
      ...(vars.registration
        ? ['vitals', 'child-vitals', 'puberty'].map(key => queryClient.invalidateQueries({ queryKey: [key] }))
        : []),
    ])
  },
})

// ── Start a visit ────────────────────────────────────────────────────────

export interface StartVisitVars {
  /** Client-chosen visit id. */
  id: string
  patientId: string
  patientName: string
  village: VisitVillage
  /**
   * ISO time the visit was started on this device: sent only when the visit is
   * replayed from the outbox (it really started earlier); a live send lets the
   * server date it.
   */
  date: string
  /** Optional notes from check-in. Absent in writes queued before the field existed. */
  registrationRemarks?: string | null
}

export function newStartVisitVars(patientId: string, patientName: string, village: VisitVillage, registrationRemarks?: string | null): StartVisitVars {
  return { id: uuidv7(), patientId, patientName, village, date: new Date().toISOString(), registrationRemarks: normalizeRegistrationRemarks(registrationRemarks) }
}

function optimisticVisit(vars: StartVisitVars): PatientVisit {
  return {
    id: vars.id,
    date: vars.date,
    patientId: vars.patientId,
    patientName: vars.patientName,
    villageCodeId: vars.village.villageCodeId,
    villageCode: vars.village.code,
    villageName: vars.village.name,
    villageColorHex: vars.village.colorHex,
    status: 'started',
    journey: blankJourney(),
    registrationRemarks: normalizeRegistrationRemarks(vars.registrationRemarks),
  }
}

export const startVisit = defineOfflineMutation({
  key: 'visits.start',
  creates: true,
  describe: (vars: StartVisitVars) => `New visit for ${vars.patientName}`,
  recordIds: vars => [vars.id],
  dependsOn: vars => [vars.patientId, vars.village.villageCodeId],
  send: (vars, ctx) =>
    saBaiAPIEndpointsVisitsCreatePostEndpoint({
      ...apiConfig,
      ...requestOptions(ctx),
      body: {
        id: vars.id,
        patientId: vars.patientId,
        villageCodeId: vars.village.villageCodeId,
        date: ctx.replay ? vars.date : undefined,
        registrationRemarks: normalizeRegistrationRemarks(vars.registrationRemarks) ?? undefined,
      },
    }).unwrap(),
  optimistic: (vars, queryClient) => {
    const visit = optimisticVisit(vars)
    upsertVisit(queryClient, visit, true)
    setLatestVisit(queryClient, vars.patientId, visit)
  },
  revert: (vars, queryClient) =>
    queryClient.setQueryData<PatientVisits | undefined>(queryKeys.patientVisits(vars.patientId), old =>
      old && { ...old, visits: old.visits.filter(v => v.id !== vars.id) }),
  onSuccess: async (_result: SaBaiAPIEndpointsVisitsCreatePostResponse, _vars, queryClient) => {
    await queryClient.invalidateQueries({ queryKey: queryKeys.patients() })
  },
})

// ── Consents and disclosures ─────────────────────────────────────────────

export interface RecordConsentVars {
  id: string
  patientId: string
  consentType: SaBaiAPIDomainConsentTypeKey
  granted: boolean
  notes: string | null
  recordedByUserId: string
  /** ISO time it was recorded on this device. */
  recordedAt: string
}

export interface RecordDisclosureVars {
  id: string
  patientId: string
  recipient: string
  purpose: string
  description: string | null
  disclosedByUserId: string
  disclosedAt: string
}

export const consentsKey = (patientId: string) => ['patients', 'consents', patientId] as const
export const disclosuresKey = (patientId: string) => ['patients', 'disclosures', patientId] as const

/**
 * Puts `item` first in a cached list, replacing the same id. A list that is not
 * cached yet starts with just this item, so the record shows straight away.
 */
function upsertFirst<T extends { id: string | number }>(queryClient: QueryClient, key: readonly unknown[], item: T) {
  queryClient.setQueryData<T[]>(key, old => [item, ...(old ?? []).filter(x => x.id !== item.id)])
}

export const recordConsent = defineOfflineMutation({
  key: 'patients.recordConsent',
  creates: true,
  describe: (vars: RecordConsentVars) => `${vars.granted ? 'Consent given' : 'Consent revoked'} (${vars.consentType})`,
  recordIds: vars => [vars.id],
  dependsOn: vars => [vars.patientId],
  send: (vars, ctx) =>
    saBaiAPIEndpointsPatientsConsentsPostEndpoint({
      ...apiConfig,
      ...requestOptions(ctx),
      path: { patientId: vars.patientId },
      body: { id: vars.id, consentType: vars.consentType, granted: vars.granted, notes: vars.notes },
    }).unwrap(),
  optimistic: (vars, queryClient) =>
    upsertFirst(queryClient, consentsKey(vars.patientId), {
      id: vars.id,
      consentType: vars.consentType,
      granted: vars.granted,
      recordedAt: vars.recordedAt,
      revokedAt: vars.granted ? null : vars.recordedAt,
      recordedByUserId: vars.recordedByUserId,
      notes: vars.notes,
    }),
  onSuccess: (_result, vars, queryClient) => queryClient.invalidateQueries({ queryKey: consentsKey(vars.patientId) }),
})

export const recordDisclosure = defineOfflineMutation({
  key: 'patients.recordDisclosure',
  creates: true,
  describe: (vars: RecordDisclosureVars) => `Disclosure to ${vars.recipient}`,
  recordIds: vars => [vars.id],
  dependsOn: vars => [vars.patientId],
  send: (vars, ctx) =>
    saBaiAPIEndpointsPatientsDisclosuresPostEndpoint({
      ...apiConfig,
      ...requestOptions(ctx),
      path: { patientId: vars.patientId },
      body: { id: vars.id, recipient: vars.recipient, purpose: vars.purpose, description: vars.description },
    }).unwrap(),
  optimistic: (vars, queryClient) =>
    upsertFirst(queryClient, disclosuresKey(vars.patientId), {
      id: vars.id,
      recipient: vars.recipient,
      purpose: vars.purpose,
      description: vars.description,
      disclosedAt: vars.disclosedAt,
      disclosedByUserId: vars.disclosedByUserId,
    }),
  onSuccess: (_result, vars, queryClient) => queryClient.invalidateQueries({ queryKey: disclosuresKey(vars.patientId) }),
})

// ── Profile photo and face ───────────────────────────────────────────────

export interface SetPatientPhotoVars {
  /** Id of this write (the photo is not a record of its own). */
  id: string
  patientId: string
  /** For the pending-changes list. */
  patientName: string
  /** The captured photo as an image data URL, kept with the queued write until it is sent. */
  image: string
}

export function newSetPatientPhotoVars(patientId: string, patientName: string, image: string): SetPatientPhotoVars {
  return { id: uuidv7(), patientId, patientName: patientName.trim(), image }
}

/**
 * The decoded photo of each queued photo write, so re-applying the optimistic
 * edit (after every refetch while it is queued) puts the same Blob in the
 * cache and the photo on screen is not reloaded each time.
 */
const optimisticPhotos = new Map<string, Blob>()

function photoBlob(vars: SetPatientPhotoVars): Blob {
  let blob = optimisticPhotos.get(vars.id)
  if (!blob) {
    blob = imageDataUrlToBlob(vars.image)
    optimisticPhotos.set(vars.id, blob)
  }
  return blob
}

/**
 * Stores a captured photo as the patient's profile photo and enrols the face
 * (see `setPatientPhotoAndFace`). Offline, or while the patient's registration
 * is still queued, it waits in the outbox behind the registration and its
 * consents, so a patient registered without a connection gets their photo
 * (and face) once the device syncs. A face the server will not enrol (no face
 * recognition consent) does not fail the write: the photo is still kept.
 */
export const setPatientPhoto = defineOfflineMutation({
  key: 'patients.setPhoto',
  describe: (vars: SetPatientPhotoVars) => `Photo of ${vars.patientName}`,
  recordIds: vars => [vars.id],
  // Waits behind a registration that was refused, rather than failing on an unknown patient.
  dependsOn: vars => [vars.patientId],
  // The photo replaces whatever is there; there is nothing seen to check it against.
  baseQueries: () => [],
  send: (vars, ctx): Promise<FaceEnrollmentResult> => setPatientPhotoAndFace(vars.patientId, vars.image, { signal: ctx.signal }),
  // Shows the photo on this device straight away, also while it waits to be sent.
  optimistic: (vars, queryClient) => {
    const blob = photoBlob(vars)
    patchPatient(queryClient, vars.patientId, () => ({ hasPhoto: true }))
    for (const size of ['thumb', 'full'] as const)
      queryClient.setQueryData([...queryKeys.patientPhoto(vars.patientId), size], blob)
  },
  revert: (vars, queryClient) => {
    optimisticPhotos.delete(vars.id)
    queryClient.removeQueries({ queryKey: queryKeys.patientPhoto(vars.patientId) })
    queryClient.invalidateQueries({ queryKey: queryKeys.patients() })
  },
  onSuccess: async (_result, vars, queryClient) => {
    optimisticPhotos.delete(vars.id)
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: queryKeys.patientPhoto(vars.patientId) }),
      queryClient.invalidateQueries({ queryKey: queryKeys.patients() }),
    ])
  },
})
