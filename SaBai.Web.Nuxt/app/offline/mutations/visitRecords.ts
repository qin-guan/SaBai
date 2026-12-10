import type { QueryClient } from '@tanstack/vue-query'
import {
  saBaiAPIEndpointsChildVitalsCreatePostEndpoint,
  saBaiAPIEndpointsChildVitalsGetByVitalsGetEndpoint,
  saBaiAPIEndpointsChildVitalsUpdateByVitalsPatchEndpoint,
  saBaiAPIEndpointsConsultsCreatePostEndpoint,
  saBaiAPIEndpointsConsultsGetEndpoint,
  saBaiAPIEndpointsConsultsListByVisitGetEndpoint,
  saBaiAPIEndpointsConsultsUpdatePatchEndpoint,
  saBaiAPIEndpointsDentalGetByVisitGetEndpoint,
  saBaiAPIEndpointsDentalUpsertByVisitPutEndpoint,
  saBaiAPIEndpointsEyesightCreatePostEndpoint,
  saBaiAPIEndpointsEyesightGetByVisitGetEndpoint,
  saBaiAPIEndpointsEyesightUpdateByVisitPatchEndpoint,
  saBaiAPIEndpointsPubertyCreatePostEndpoint,
  saBaiAPIEndpointsPubertyGetByVitalsGetEndpoint,
  saBaiAPIEndpointsPubertyUpdateByVitalsPatchEndpoint,
  saBaiAPIEndpointsVitalsCreatePostEndpoint,
  saBaiAPIEndpointsVitalsGetByVisitGetEndpoint,
  saBaiAPIEndpointsVitalsListByPatientGetEndpoint,
  saBaiAPIEndpointsVitalsUpdateByVisitPatchEndpoint,
} from '@sabai/sdk/clients'
import type {
  SaBaiAPIDomainDiagnosisCategoryKey,
  SaBaiAPIEndpointsChildVitalsCreatePostRequest,
  SaBaiAPIEndpointsChildVitalsGetByVitalsGetResponse,
  SaBaiAPIEndpointsConsultsGetResponse,
  SaBaiAPIEndpointsConsultsListByVisitGetResponse,
  SaBaiAPIEndpointsDentalDentalConsultResponse,
  SaBaiAPIEndpointsDentalUpsertByVisitPutRequest,
  SaBaiAPIEndpointsEyesightCreatePostRequest,
  SaBaiAPIEndpointsEyesightGetByVisitGetResponse,
  SaBaiAPIEndpointsPubertyCreatePostRequest,
  SaBaiAPIEndpointsPubertyGetByVitalsGetResponse,
  SaBaiAPIEndpointsVitalsCreatePostRequest,
  SaBaiAPIEndpointsVitalsGetByVisitGetResponse,
} from '@sabai/sdk/types'
import { defineOfflineMutation, requestOptions } from '~/offline/defineOfflineMutation'
import { apiConfig, queryKeys } from '~/utils/api'
import { orNoRecord } from '~/utils/apiErrors'
import { withoutRemovedDentalFields } from '~/utils/dental'
import { ACUITY_FIELDS, applyLowVision } from '~/utils/lowVision'

/**
 * Station records for one visit: vitals, eyesight, dental and consults.
 * Vitals, eyesight and dental hold one record per visit, so each is cached
 * under its per-visit key (`queryKeys.vitals(visitId)` …) which both the form
 * and the visit summary read; a consult is added to `queryKeys.consults(visitId)`.
 */

export type VisitVitals = SaBaiAPIEndpointsVitalsGetByVisitGetResponse
export type VisitEyesight = SaBaiAPIEndpointsEyesightGetByVisitGetResponse
export type VisitDental = SaBaiAPIEndpointsDentalDentalConsultResponse
export type VisitConsult = SaBaiAPIEndpointsConsultsListByVisitGetResponse
export type VitalsChildVitals = SaBaiAPIEndpointsChildVitalsGetByVitalsGetResponse
export type VitalsPuberty = SaBaiAPIEndpointsPubertyGetByVitalsGetResponse

// ── Reads ────────────────────────────────────────────────────────────────

/*
 * One visit's (or vitals record's) saved record: `null` when none was recorded
 * yet. The API answers 404 for "none"; that is an empty form, not a failed load,
 * and must not leave the query without data (see `orNoRecord`).
 */

export const fetchVisitVitals = (visitId: string, signal?: AbortSignal) =>
  orNoRecord(saBaiAPIEndpointsVitalsGetByVisitGetEndpoint({ ...apiConfig, path: { visitId }, signal }).unwrap())

/** Every visit's vitals of a patient (no dates: join to the visits by `visitId`). */
export const fetchPatientVitals = (patientId: string, signal?: AbortSignal) =>
  saBaiAPIEndpointsVitalsListByPatientGetEndpoint({ ...apiConfig, path: { patientId }, signal }).unwrap()

/** Child vitals / puberty of a vitals record. */
export const fetchChildVitals = (vitalsId: string, signal?: AbortSignal) =>
  orNoRecord(saBaiAPIEndpointsChildVitalsGetByVitalsGetEndpoint({ ...apiConfig, path: { vitalsId }, signal }).unwrap())

export const fetchPuberty = (vitalsId: string, signal?: AbortSignal) =>
  orNoRecord(saBaiAPIEndpointsPubertyGetByVitalsGetEndpoint({ ...apiConfig, path: { vitalsId }, signal }).unwrap())

export const fetchVisitEyesight = (visitId: string, signal?: AbortSignal) =>
  orNoRecord(saBaiAPIEndpointsEyesightGetByVisitGetEndpoint({ ...apiConfig, path: { visitId }, signal }).unwrap())

export const fetchVisitDental = (visitId: string, signal?: AbortSignal) =>
  orNoRecord(saBaiAPIEndpointsDentalGetByVisitGetEndpoint({ ...apiConfig, path: { visitId }, signal }).unwrap())

export const fetchVisitConsults = (visitId: string, signal?: AbortSignal) =>
  saBaiAPIEndpointsConsultsListByVisitGetEndpoint({ ...apiConfig, path: { visitId }, signal }).unwrap()

export const fetchConsult = (id: string, signal?: AbortSignal) =>
  saBaiAPIEndpointsConsultsGetEndpoint({ ...apiConfig, path: { id }, signal }).unwrap()

// ── Cache edits ──────────────────────────────────────────────────────────

type JourneyStation = 'vitals' | 'vision' | 'consult' | 'dental'

interface JourneyShape { [key: string]: unknown }
interface VisitWithJourney { id: string, journey?: JourneyShape }
interface PatientWithJourney { lastVisitId?: string | null, lastVisitJourney?: JourneyShape | null }

/** `journey` with `station` marked as recorded; keeps an earlier timestamp. */
function withStationDone<T extends JourneyShape>(journey: T, station: JourneyStation, at: string): T {
  if (journey[station] === true) return journey
  return { ...journey, [station]: true, [`${station}At`]: at }
}

/**
 * Marks the visit's journey step as recorded in every cached patient visit
 * list and station worklist, so the journey bars follow an offline save.
 * Lists that are not cached, or have another shape, are left alone.
 */
export function markJourneyDone(queryClient: QueryClient, visitId: string, station: JourneyStation, at: string) {
  queryClient.setQueriesData<{ visits?: VisitWithJourney[] }>(
    { queryKey: ['patients', 'visits'] },
    (old) => {
      if (!old || !Array.isArray(old.visits)) return old
      if (!old.visits.some(v => v.id === visitId && v.journey && v.journey[station] !== true)) return old
      return {
        ...old,
        visits: old.visits.map(v =>
          v.id === visitId && v.journey ? { ...v, journey: withStationDone(v.journey, station, at) } : v),
      }
    },
  )
  queryClient.setQueryData<{ patients?: PatientWithJourney[] }>(queryKeys.patientsWithLatestVisit(), (old) => {
    if (!old || !Array.isArray(old.patients)) return old
    if (!old.patients.some(p => p.lastVisitId === visitId && p.lastVisitJourney && p.lastVisitJourney[station] !== true)) return old
    return {
      ...old,
      patients: old.patients.map(p =>
        p.lastVisitId === visitId && p.lastVisitJourney
          ? { ...p, lastVisitJourney: withStationDone(p.lastVisitJourney, station, at) }
          : p),
    }
  })
}

/** Fields of `changes` that are set (not null/undefined): what a PATCH by visit applies. */
function definedFields<T extends object>(changes: T): Partial<T> {
  return Object.fromEntries(Object.entries(changes).filter(([, value]) => value != null)) as Partial<T>
}

/** A station record needs its visit and (when the screen knows it) its patient on the server first. */
const stationDependsOn = (vars: { visitId: string, patientId?: string }) =>
  [vars.visitId, ...(vars.patientId ? [vars.patientId] : [])]

const refreshAfterSave = async (queryClient: QueryClient, visitKey: readonly unknown[]) => {
  await Promise.all([
    queryClient.invalidateQueries({ queryKey: visitKey }),
    // Journey bars and station backlogs.
    queryClient.invalidateQueries({ queryKey: queryKeys.patients() }),
  ])
}

// ── Vitals ───────────────────────────────────────────────────────────────

export type VitalsFields = Omit<SaBaiAPIEndpointsVitalsCreatePostRequest, 'id' | 'visitId'>

export interface SaveVitalsVars {
  /** The visit's vitals record id: the cached one for an edit, a new `uuidv7()` for a create. */
  id: string
  visitId: string
  /** The visit's patient, when the screen knows it (see `dependsOn`). */
  patientId?: string
  /** Shown in the pending-changes list. */
  patientName?: string
  recordedAt: string
  fields: VitalsFields
}

const describeVitals = (vars: SaveVitalsVars) => `Vitals for ${vars.patientName ?? 'patient'}`

/** Vitals as cached after a create (every field present) or a PATCH by visit (set fields only). */
function vitalsRecord(vars: SaveVitalsVars, old: VisitVitals | undefined, patch: boolean): VisitVitals {
  const blank: VisitVitals = {
    id: vars.id,
    visitId: vars.visitId,
    height: null,
    weight: null,
    temperature: null,
    systolic: null,
    diastolic: null,
    heartRate: null,
    hemocueCount: null,
    diabetesMellitus: null,
    urineTest: null,
    bloodGlucoseNonFasting: null,
    bloodGlucoseFasting: null,
    hba1c: null,
    others: null,
  }
  const changes = patch ? definedFields(vars.fields) : vars.fields
  return { ...blank, ...old, ...changes, id: old?.id ?? vars.id, visitId: vars.visitId } as VisitVitals
}

function applyVitals(queryClient: QueryClient, vars: SaveVitalsVars, patch: boolean) {
  queryClient.setQueryData<VisitVitals>(queryKeys.vitals(vars.visitId), old => vitalsRecord(vars, old, patch))
  markJourneyDone(queryClient, vars.visitId, 'vitals', vars.recordedAt)
}

const afterVitalsSave = (saved: VisitVitals, vars: SaveVitalsVars, queryClient: QueryClient) => {
  queryClient.setQueryData<VisitVitals>(queryKeys.vitals(vars.visitId), saved)
  return refreshAfterSave(queryClient, queryKeys.vitals(vars.visitId))
}

export const createVitals = defineOfflineMutation({
  key: 'vitals.create',
  creates: true,
  describe: describeVitals,
  recordIds: (vars: SaveVitalsVars) => [vars.id],
  dependsOn: stationDependsOn,
  send: (vars: SaveVitalsVars, ctx) =>
    saBaiAPIEndpointsVitalsCreatePostEndpoint({
      ...apiConfig,
      ...requestOptions(ctx),
      body: { ...vars.fields, id: vars.id, visitId: vars.visitId },
    }).unwrap(),
  optimistic: (vars, queryClient) => applyVitals(queryClient, vars, false),
  onSuccess: afterVitalsSave,
})

export const updateVitals = defineOfflineMutation({
  key: 'vitals.update',
  describe: describeVitals,
  recordIds: (vars: SaveVitalsVars) => [vars.id],
  dependsOn: stationDependsOn,
  // The form shows the visit's saved vitals.
  baseQueries: vars => [queryKeys.vitals(vars.visitId)],
  send: (vars: SaveVitalsVars, ctx) =>
    saBaiAPIEndpointsVitalsUpdateByVisitPatchEndpoint({
      ...apiConfig,
      ...requestOptions(ctx),
      path: { visitId: vars.visitId },
      body: vars.fields,
    }).unwrap(),
  optimistic: (vars, queryClient) => applyVitals(queryClient, vars, true),
  onSuccess: afterVitalsSave,
})

// ── Child vitals & puberty ───────────────────────────────────────────────
// Both belong to a vitals record (one each), so they are saved after the
// vitals: a new record is a create under a client-chosen id, an existing one a
// PATCH by vitals id. Queued behind the vitals write they depend on.

export type ChildVitalsFields = Omit<SaBaiAPIEndpointsChildVitalsCreatePostRequest, 'id' | 'vitalsId'>
export type PubertyFields = Omit<SaBaiAPIEndpointsPubertyCreatePostRequest, 'id' | 'vitalsId'>

interface SaveVitalsExtraVars<TFields> {
  /** The new record's id (a create); a PATCH is addressed by `vitalsId`. */
  id: string
  vitalsId: string
  visitId: string
  patientId?: string
  patientName?: string
  fields: TFields
}
export type SaveChildVitalsVars = SaveVitalsExtraVars<ChildVitalsFields>
export type SavePubertyVars = SaveVitalsExtraVars<PubertyFields>

/** The vitals (just written, maybe still queued) and the visit's patient must exist on the server first. */
const vitalsExtraDependsOn = (vars: { vitalsId: string, visitId: string, patientId?: string }) =>
  [vars.vitalsId, ...stationDependsOn(vars)]

const BLANK_CHILD_VITALS = {
  grossMotor: null,
  redReflex: null,
  scoliosis: null,
  pallor: null,
  oralCavity: null,
  heart: null,
  abdomen: null,
  lungs: null,
  hernialOrifices: null,
} satisfies Omit<VitalsChildVitals, 'id' | 'vitalsId'>

const BLANK_PUBERTY = {
  pubarche: null,
  pubarcheAge: null,
  thelarche: null,
  thelarcheAge: null,
  menarche: null,
  menarcheAge: null,
  voiceChange: null,
  voiceChangeAge: null,
  testicularGrowth: null,
  testicularGrowthAge: null,
  additionalNotes: null,
} satisfies Omit<VitalsPuberty, 'id' | 'vitalsId'>

const describeChildVitals = (vars: SaveChildVitalsVars) => `Child vitals for ${vars.patientName ?? 'patient'}`
const describePuberty = (vars: SavePubertyVars) => `Puberty assessment for ${vars.patientName ?? 'patient'}`

function applyChildVitals(vars: SaveChildVitalsVars, queryClient: QueryClient, patch: boolean) {
  queryClient.setQueryData<VitalsChildVitals>(queryKeys.childVitals(vars.vitalsId), old => ({
    ...BLANK_CHILD_VITALS,
    ...old,
    ...(patch ? definedFields(vars.fields) : vars.fields),
    id: old?.id ?? vars.id,
    vitalsId: vars.vitalsId,
  }) as VitalsChildVitals)
}

function applyPuberty(vars: SavePubertyVars, queryClient: QueryClient, patch: boolean) {
  queryClient.setQueryData<VitalsPuberty>(queryKeys.puberty(vars.vitalsId), old => ({
    ...BLANK_PUBERTY,
    ...old,
    ...(patch ? definedFields(vars.fields) : vars.fields),
    id: old?.id ?? vars.id,
    vitalsId: vars.vitalsId,
  }) as VitalsPuberty)
}

export const createChildVitals = defineOfflineMutation({
  key: 'child-vitals.create',
  creates: true,
  describe: describeChildVitals,
  recordIds: (vars: SaveChildVitalsVars) => [vars.id],
  dependsOn: vitalsExtraDependsOn,
  send: (vars: SaveChildVitalsVars, ctx) =>
    saBaiAPIEndpointsChildVitalsCreatePostEndpoint({
      ...apiConfig,
      ...requestOptions(ctx),
      body: { ...vars.fields, id: vars.id, vitalsId: vars.vitalsId },
    }).unwrap(),
  optimistic: (vars, queryClient) => applyChildVitals(vars, queryClient, false),
  onSuccess: (saved, vars, queryClient) => {
    queryClient.setQueryData<VitalsChildVitals>(queryKeys.childVitals(vars.vitalsId), saved as VitalsChildVitals)
  },
})

export const updateChildVitals = defineOfflineMutation({
  key: 'child-vitals.update',
  describe: describeChildVitals,
  recordIds: (vars: SaveChildVitalsVars) => [vars.id],
  dependsOn: vitalsExtraDependsOn,
  baseQueries: vars => [queryKeys.childVitals(vars.vitalsId)],
  send: (vars: SaveChildVitalsVars, ctx) =>
    saBaiAPIEndpointsChildVitalsUpdateByVitalsPatchEndpoint({
      ...apiConfig,
      ...requestOptions(ctx),
      path: { vitalsId: vars.vitalsId },
      body: vars.fields,
    }).unwrap(),
  optimistic: (vars, queryClient) => applyChildVitals(vars, queryClient, true),
  onSuccess: (saved, vars, queryClient) => {
    queryClient.setQueryData<VitalsChildVitals>(queryKeys.childVitals(vars.vitalsId), saved as VitalsChildVitals)
  },
})

export const createPuberty = defineOfflineMutation({
  key: 'puberty.create',
  creates: true,
  describe: describePuberty,
  recordIds: (vars: SavePubertyVars) => [vars.id],
  dependsOn: vitalsExtraDependsOn,
  send: (vars: SavePubertyVars, ctx) =>
    saBaiAPIEndpointsPubertyCreatePostEndpoint({
      ...apiConfig,
      ...requestOptions(ctx),
      body: { ...vars.fields, id: vars.id, vitalsId: vars.vitalsId },
    }).unwrap(),
  optimistic: (vars, queryClient) => applyPuberty(vars, queryClient, false),
  onSuccess: (saved, vars, queryClient) => {
    queryClient.setQueryData<VitalsPuberty>(queryKeys.puberty(vars.vitalsId), saved as VitalsPuberty)
  },
})

export const updatePuberty = defineOfflineMutation({
  key: 'puberty.update',
  describe: describePuberty,
  recordIds: (vars: SavePubertyVars) => [vars.id],
  dependsOn: vitalsExtraDependsOn,
  baseQueries: vars => [queryKeys.puberty(vars.vitalsId)],
  send: (vars: SavePubertyVars, ctx) =>
    saBaiAPIEndpointsPubertyUpdateByVitalsPatchEndpoint({
      ...apiConfig,
      ...requestOptions(ctx),
      path: { vitalsId: vars.vitalsId },
      body: vars.fields,
    }).unwrap(),
  optimistic: (vars, queryClient) => applyPuberty(vars, queryClient, true),
  onSuccess: (saved, vars, queryClient) => {
    queryClient.setQueryData<VitalsPuberty>(queryKeys.puberty(vars.vitalsId), saved as VitalsPuberty)
  },
})

// ── Eyesight ─────────────────────────────────────────────────────────────

export type EyesightFields = Omit<SaBaiAPIEndpointsEyesightCreatePostRequest, 'id' | 'visitId'>

export interface SaveEyesightVars {
  id: string
  visitId: string
  /** The visit's patient, when the screen knows it (see `dependsOn`). */
  patientId?: string
  patientName?: string
  recordedAt: string
  fields: EyesightFields
}

const describeEyesight = (vars: SaveEyesightVars) => `Vision for ${vars.patientName ?? 'patient'}`

function eyesightRecord(vars: SaveEyesightVars, old: VisitEyesight | undefined): VisitEyesight {
  const blank: VisitEyesight = {
    id: vars.id,
    visitId: vars.visitId,
    leftEyeDegree: null,
    rightEyeDegree: null,
    leftEyeDegreeAfterGlasses: null,
    rightEyeDegreeAfterGlasses: null,
    lowVisionResults: null,
    leftEyePinhole: null,
    rightEyePinhole: null,
    leftAstigmatism: null,
    rightAstigmatism: null,
    comments: null,
    leftPrescribedGlassesDegree: null,
    rightPrescribedGlassesDegree: null,
  }
  const { lowVisionResults: sentAnswers, ...sent } = vars.fields
  const fields = definedFields(sent)
  // The four acuity readings and their low-vision answers follow the API's rules (`applyLowVision`),
  // not a plain merge: answers set the reading they stand for, and a reading sent alone drops its answers.
  // Records cached or queued before the answers existed have none; an empty reading string clears it.
  const applied = applyLowVision({ ...old } as Parameters<typeof applyLowVision>[0], sent, sentAnswers)
  for (const key of ACUITY_FIELDS)
    delete fields[key]
  const merged = {
    ...blank,
    ...old,
    ...fields,
    ...applied.readings,
    lowVisionResults: applied.lowVisionResults,
    id: old?.id ?? vars.id,
    visitId: vars.visitId,
  } as VisitEyesight
  return merged
}

function applyEyesight(vars: SaveEyesightVars, queryClient: QueryClient) {
  queryClient.setQueryData<VisitEyesight>(queryKeys.eyesight(vars.visitId), old => eyesightRecord(vars, old))
  markJourneyDone(queryClient, vars.visitId, 'vision', vars.recordedAt)
}

const afterEyesightSave = (saved: VisitEyesight, vars: SaveEyesightVars, queryClient: QueryClient) => {
  queryClient.setQueryData<VisitEyesight>(queryKeys.eyesight(vars.visitId), saved)
  return refreshAfterSave(queryClient, queryKeys.eyesight(vars.visitId))
}

export const createEyesight = defineOfflineMutation({
  key: 'eyesight.create',
  creates: true,
  describe: describeEyesight,
  recordIds: (vars: SaveEyesightVars) => [vars.id],
  dependsOn: stationDependsOn,
  send: (vars: SaveEyesightVars, ctx) =>
    saBaiAPIEndpointsEyesightCreatePostEndpoint({
      ...apiConfig,
      ...requestOptions(ctx),
      body: { ...vars.fields, id: vars.id, visitId: vars.visitId },
    }).unwrap(),
  optimistic: applyEyesight,
  onSuccess: afterEyesightSave,
})

export const updateEyesight = defineOfflineMutation({
  key: 'eyesight.update',
  describe: describeEyesight,
  recordIds: (vars: SaveEyesightVars) => [vars.id],
  dependsOn: stationDependsOn,
  // The form shows the visit's saved eyesight.
  baseQueries: vars => [queryKeys.eyesight(vars.visitId)],
  send: (vars: SaveEyesightVars, ctx) =>
    saBaiAPIEndpointsEyesightUpdateByVisitPatchEndpoint({
      ...apiConfig,
      ...requestOptions(ctx),
      path: { visitId: vars.visitId },
      body: vars.fields,
    }).unwrap(),
  optimistic: applyEyesight,
  onSuccess: afterEyesightSave,
})

// ── Dental ───────────────────────────────────────────────────────────────

export type DentalFields = Omit<SaBaiAPIEndpointsDentalUpsertByVisitPutRequest, 'id'>

export interface SaveDentalVars {
  /** The visit's dental record id: the cached one when there is one, otherwise a new `uuidv7()`. */
  id: string
  visitId: string
  /** The visit's patient, when the screen knows it (see `dependsOn`). */
  patientId?: string
  patientName?: string
  recordedAt: string
  fields: DentalFields
}

/** The PUT replaces the whole record, so the cached copy becomes the request. */
function applyDental(vars: SaveDentalVars, queryClient: QueryClient) {
  queryClient.setQueryData<VisitDental>(queryKeys.dental(vars.visitId), old => ({
    ...old,
    ...withoutRemovedDentalFields(vars.fields),
    diagnoses: vars.fields.diagnoses ?? [],
    id: old?.id ?? vars.id,
  }) as VisitDental)
  markJourneyDone(queryClient, vars.visitId, 'dental', vars.recordedAt)
}

export const saveDental = defineOfflineMutation({
  key: 'dental.save',
  describe: (vars: SaveDentalVars) => `Dental consult for ${vars.patientName ?? 'patient'}`,
  recordIds: (vars: SaveDentalVars) => [vars.id],
  dependsOn: stationDependsOn,
  baseQueries: vars => [queryKeys.dental(vars.visitId)],
  send: (vars: SaveDentalVars, ctx) =>
    saBaiAPIEndpointsDentalUpsertByVisitPutEndpoint({
      ...apiConfig,
      ...requestOptions(ctx),
      path: { visitId: vars.visitId },
      // Writes queued before dental referrals became referrals may still carry the removed referral fields.
      body: { ...withoutRemovedDentalFields(vars.fields), id: vars.id },
    }).unwrap(),
  optimistic: applyDental,
  onSuccess: (saved, vars, queryClient) => {
    queryClient.setQueryData<VisitDental>(queryKeys.dental(vars.visitId), saved as VisitDental)
    return refreshAfterSave(queryClient, queryKeys.dental(vars.visitId))
  },
})

// ── Consults ─────────────────────────────────────────────────────────────

export interface ConsultDiagnosisVars {
  id: string
  details: string
  category: SaBaiAPIDomainDiagnosisCategoryKey
}

export interface CreateConsultVars {
  /** Client-chosen ids: the create endpoint is idempotent on them. */
  id: string
  visitId: string
  /** The visit's patient, when the screen knows it (see `dependsOn`). */
  patientId?: string
  patientName?: string
  /** Who writes the consult, for the optimistic copy. */
  doctorId: string
  doctorNickname: string
  /** When the consult was written (ISO). */
  date: string
  pastMedicalHistory?: string | null
  consultation?: string | null
  treatmentPlan?: string | null
  referredFor?: string | null
  /** Up to 255 characters. */
  referralSummary?: string | null
  referralNotes?: string | null
  remarks?: string | null
  diagnoses: ConsultDiagnosisVars[]
}

function consultRecord(vars: CreateConsultVars): VisitConsult & SaBaiAPIEndpointsConsultsGetResponse {
  return {
    id: vars.id,
    visitId: vars.visitId,
    date: vars.date,
    pastMedicalHistory: vars.pastMedicalHistory ?? null,
    consultation: vars.consultation ?? null,
    treatmentPlan: vars.treatmentPlan ?? null,
    referredFor: vars.referredFor ?? null,
    referralSummary: vars.referralSummary ?? null,
    referralNotes: vars.referralNotes ?? null,
    remarks: vars.remarks ?? null,
    doctorId: vars.doctorId,
    doctorNickname: vars.doctorNickname,
    diagnoses: vars.diagnoses.map(d => ({ id: d.id, consultId: vars.id, details: d.details, category: d.category })),
    // A consult being written now is open for edits; the server flags it once the edit window has passed.
    isEditLocked: false,
  }
}

/** Puts the consult first in the visit's list (newest first), replacing an entry with the same id. */
function upsertConsult(queryClient: QueryClient, consult: VisitConsult) {
  queryClient.setQueryData<VisitConsult[]>(queryKeys.consults(consult.visitId), (old) => {
    if (!old) return [consult]
    const index = old.findIndex(c => c.id === consult.id)
    return index === -1 ? [consult, ...old] : old.map(c => (c.id === consult.id ? consult : c))
  })
  queryClient.setQueryData<SaBaiAPIEndpointsConsultsGetResponse>(queryKeys.consult(consult.id), consult)
}

export const createConsult = defineOfflineMutation({
  key: 'consults.create',
  creates: true,
  describe: (vars: CreateConsultVars) => `Consult for ${vars.patientName ?? 'patient'}`,
  recordIds: (vars: CreateConsultVars) => [vars.id, ...vars.diagnoses.map(d => d.id)],
  dependsOn: stationDependsOn,
  send: (vars: CreateConsultVars, ctx) =>
    saBaiAPIEndpointsConsultsCreatePostEndpoint({
      ...apiConfig,
      ...requestOptions(ctx),
      body: {
        id: vars.id,
        visitId: vars.visitId,
        pastMedicalHistory: vars.pastMedicalHistory,
        consultation: vars.consultation,
        treatmentPlan: vars.treatmentPlan,
        referredFor: vars.referredFor,
        referralSummary: vars.referralSummary || null,
        referralNotes: vars.referralNotes,
        remarks: vars.remarks,
        diagnoses: vars.diagnoses.map(d => ({ id: d.id, details: d.details, category: d.category })),
      },
    }).unwrap(),
  optimistic: (vars, queryClient) => {
    upsertConsult(queryClient, consultRecord(vars))
    markJourneyDone(queryClient, vars.visitId, 'consult', vars.date)
  },
  revert: (vars, queryClient) => {
    queryClient.setQueryData<VisitConsult[]>(queryKeys.consults(vars.visitId), old => old?.filter(c => c.id !== vars.id))
    queryClient.removeQueries({ queryKey: queryKeys.consult(vars.id), exact: true })
  },
  onSuccess: async (saved, vars, queryClient) => {
    upsertConsult(queryClient, saved as VisitConsult)
    await refreshAfterSave(queryClient, queryKeys.consults(vars.visitId))
  },
})

export interface UpdateConsultVars {
  /** The consult being amended (saved, or still queued: the outbox keeps the writes in order). */
  id: string
  visitId: string
  /** The visit's patient, when the screen knows it (see `dependsOn`). */
  patientId?: string
  patientName?: string
  pastMedicalHistory: string
  consultation: string
  treatmentPlan: string
  remarks: string
  /**
   * Set when the consult was already referred: the amend can change the summary and notes
   * (type and bus run stay as they were). Omit when there is no referral.
   */
  referralSummary?: string
  referralNotes?: string
  /** The consult's complete diagnoses after the edit: existing ids kept, new ones with a client `uuidv7()`. */
  diagnoses: ConsultDiagnosisVars[]
}

/** `old` with the amended fields applied; referral type, doctor, date and lock flag stay as they were. */
function amendedConsult<T extends VisitConsult>(old: T, vars: UpdateConsultVars): T {
  return {
    ...old,
    pastMedicalHistory: vars.pastMedicalHistory,
    consultation: vars.consultation,
    treatmentPlan: vars.treatmentPlan,
    remarks: vars.remarks,
    ...(vars.referralSummary !== undefined
      ? { referralSummary: vars.referralSummary.trim() || null }
      : {}),
    ...(vars.referralNotes !== undefined
      ? { referralNotes: vars.referralNotes.trim() || null }
      : {}),
    diagnoses: vars.diagnoses.map(d => ({ id: d.id, consultId: vars.id, details: d.details, category: d.category })),
  }
}

/** Keeps the referral rows shown under Previous consults in step with an amend of the notes/summary. */
function patchConsultReferralCopies(
  queryClient: QueryClient,
  consultId: string,
  vars: UpdateConsultVars,
) {
  if (vars.referralSummary === undefined && vars.referralNotes === undefined)
    return
  const patch: { referralSummary?: string | null, referralNotes?: string | null } = {}
  if (vars.referralSummary !== undefined)
    patch.referralSummary = vars.referralSummary.trim() || null
  if (vars.referralNotes !== undefined)
    patch.referralNotes = vars.referralNotes.trim() || null
  queryClient.setQueryData<Array<{ id: string, referralSummary: string | null, referralNotes: string | null }>>(
    queryKeys.referralsByConsult(consultId),
    old => old?.map(r => ({ ...r, ...patch })),
  )
  queryClient.setQueryData<Array<{ id: string, consultId?: string | null, referralSummary?: string | null, referralNotes?: string | null }>>(
    queryKeys.referrals(),
    old => old?.map(r => (r.consultId === consultId ? { ...r, ...patch } : r)),
  )
}

export const updateConsult = defineOfflineMutation({
  key: 'consults.update',
  describe: (vars: UpdateConsultVars) => `Consult changes for ${vars.patientName ?? 'patient'}`,
  // Shares the consult's id (and its diagnoses') with a queued create, so the amend waits behind it.
  recordIds: (vars: UpdateConsultVars) => [vars.id, ...vars.diagnoses.map(d => d.id)],
  dependsOn: (vars: UpdateConsultVars) => [vars.id, ...stationDependsOn(vars)],
  // The form shows the visit's saved consults.
  baseQueries: vars => [queryKeys.consults(vars.visitId)],
  send: (vars: UpdateConsultVars, ctx) =>
    saBaiAPIEndpointsConsultsUpdatePatchEndpoint({
      ...apiConfig,
      ...requestOptions(ctx),
      path: { id: vars.id },
      // The API leaves omitted or null fields unchanged, so a cleared field goes as ''.
      // Referral type and bus run are never sent: an amend does not change them.
      body: {
        pastMedicalHistory: vars.pastMedicalHistory,
        consultation: vars.consultation,
        treatmentPlan: vars.treatmentPlan,
        remarks: vars.remarks,
        ...(vars.referralSummary !== undefined ? { referralSummary: vars.referralSummary } : {}),
        ...(vars.referralNotes !== undefined ? { referralNotes: vars.referralNotes } : {}),
        diagnoses: vars.diagnoses.map(d => ({ id: d.id, details: d.details, category: d.category })),
      },
    }).unwrap(),
  optimistic: (vars, queryClient) => {
    queryClient.setQueryData<VisitConsult[]>(queryKeys.consults(vars.visitId), old =>
      old?.map(c => (c.id === vars.id ? amendedConsult(c, vars) : c)))
    queryClient.setQueryData<SaBaiAPIEndpointsConsultsGetResponse>(queryKeys.consult(vars.id), old =>
      old && amendedConsult(old, vars))
    patchConsultReferralCopies(queryClient, vars.id, vars)
  },
  onSuccess: async (saved, vars, queryClient) => {
    // The response has no edit-lock flag; an amend only succeeds while the consult is open.
    const merge = <T extends VisitConsult>(old: T | undefined) =>
      ({ ...old, ...(saved as VisitConsult), isEditLocked: old?.isEditLocked ?? false }) as T
    queryClient.setQueryData<VisitConsult[]>(queryKeys.consults(vars.visitId), old =>
      old?.map(c => (c.id === vars.id ? merge(c) : c)))
    queryClient.setQueryData<SaBaiAPIEndpointsConsultsGetResponse>(queryKeys.consult(vars.id), old => merge(old))
    await refreshAfterSave(queryClient, queryKeys.consults(vars.visitId))
    if (vars.referralSummary !== undefined || vars.referralNotes !== undefined) {
      await queryClient.invalidateQueries({ queryKey: queryKeys.referralsByConsult(vars.id) })
      await queryClient.invalidateQueries({ queryKey: queryKeys.referrals() })
    }
  },
})
