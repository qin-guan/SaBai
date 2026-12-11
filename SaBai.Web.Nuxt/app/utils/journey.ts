/**
 * A visit's journey through the clinic:
 *
 *   Vitals → Vision → Consult → Dental (optional) → Pharmacy (optional)
 *
 * Built from the API's per-visit `journey` flags so every screen (patient list,
 * patient record, station pages) shows the same at-a-glance status.
 */

import { patientLinkFor } from './paths'
import { isRecentVisit } from './patient'

export type StationKey = 'vitals' | 'vision' | 'consults' | 'dental' | 'pharmacy'

/**
 * - `done`: recorded.
 * - `todo`: still needed (required step, a dental referral, or undispensed medication).
 * - `optional`: not needed unless asked for (no dental referral / nothing prescribed).
 */
export type StepState = 'done' | 'todo' | 'optional'

export interface Journey {
  vitals: boolean
  vision: boolean
  consult: boolean
  dental: boolean
  dentalReferred: boolean
  pharmacyOrders: number
  pharmacyPending: number
  /** When each step was recorded (ISO); used for station throughput and wait. */
  vitalsAt?: string | null
  visionAt?: string | null
  consultAt?: string | null
  dentalAt?: string | null
  pharmacyAt?: string | null
  /** Staff closed the visit because the patient left early: in no queue, and it cannot be resumed. */
  abandoned?: boolean
}

export interface JourneyStep {
  key: StationKey
  label: string
  state: StepState
  /** Short status for tooltips / screen readers, e.g. "Referred", "2 to dispense". */
  detail: string
  optional: boolean
}

export const STATIONS: { key: StationKey, label: string, optional: boolean }[] = [
  { key: 'vitals', label: 'Vitals', optional: false },
  { key: 'vision', label: 'Vision', optional: false },
  { key: 'consults', label: 'Consult', optional: false },
  { key: 'dental', label: 'Dental', optional: true },
  { key: 'pharmacy', label: 'Pharmacy', optional: true },
]

export function isStationKey(value: unknown): value is StationKey {
  return typeof value === 'string' && STATIONS.some(s => s.key === value)
}

export function stationLabel(key: StationKey) {
  return STATIONS.find(s => s.key === key)!.label
}

export function journeySteps(journey: Journey): JourneyStep[] {
  return STATIONS.map(({ key, label, optional }) => {
    const { state, detail } = stepState(journey, key)
    return { key, label, optional, state, detail }
  })
}

export function stepState(journey: Journey, key: StationKey): { state: StepState, detail: string } {
  switch (key) {
    case 'vitals':
      return journey.vitals ? { state: 'done', detail: 'Recorded' } : { state: 'todo', detail: 'Not yet' }
    case 'vision':
      return journey.vision ? { state: 'done', detail: 'Recorded' } : { state: 'todo', detail: 'Not yet' }
    case 'consults':
      return journey.consult ? { state: 'done', detail: 'Seen' } : { state: 'todo', detail: 'Not yet' }
    case 'dental':
      if (journey.dental)
        return { state: 'done', detail: 'Seen' }
      return journey.dentalReferred
        ? { state: 'todo', detail: 'Referred' }
        : { state: 'optional', detail: 'If needed' }
    case 'pharmacy':
      if (journey.pharmacyPending > 0)
        return { state: 'todo', detail: `${journey.pharmacyPending} to dispense` }
      return journey.pharmacyOrders > 0
        ? { state: 'done', detail: 'Dispensed' }
        : { state: 'optional', detail: 'Nothing prescribed' }
  }
}

/** The first step still to do, or null when the journey is complete or the visit was abandoned. */
export function nextStep(journey: Journey): JourneyStep | null {
  if (journey.abandoned)
    return null
  return journeySteps(journey).find(s => s.state === 'todo') ?? null
}

/** How many required steps (vitals, vision, consult) are done. */
export function requiredProgress(journey: Journey) {
  const required = journeySteps(journey).filter(s => !s.optional)
  return { done: required.filter(s => s.state === 'done').length, total: required.length }
}

/**
 * Whether a patient belongs in a station's "waiting" list:
 *  - vitals / vision / consult: not recorded yet;
 *  - dental: not seen yet, and referred or done with their consult (it is
 *    optional, so it isn't waiting for patients still in the main flow);
 *  - pharmacy: has medication still to dispense.
 */
export function isWaitingFor(journey: Journey, station: StationKey) {
  if (journey.abandoned)
    return false
  const { state } = stepState(journey, station)
  if (station === 'dental')
    return state !== 'done' && (journey.dentalReferred || journey.consult)
  return state === 'todo'
}

/**
 * Whether a patient is in a station's queue now: their visit is still waiting
 * for the station (see `isWaitingFor`) and started within the last 12 hours.
 *
 * The window rolls from `now` rather than cutting at midnight, so clinics that
 * run overnight keep their queues. A visit older than that was left unfinished
 * (the patient went home before every station saw them) and is never queued
 * again; a return visit starts a new one.
 */
export function isQueuedFor(
  journey: Journey | null | undefined,
  visitDate: Date | string | null | undefined,
  station: StationKey,
  now = new Date(),
) {
  return !!journey && isRecentVisit(visitDate, now) && isWaitingFor(journey, station)
}

export type PatientJourneyStatus =
  | 'in-progress'
  | 'waiting:vitals'
  | 'waiting:vision'
  | 'waiting:consults'
  | 'waiting:dental'
  | 'waiting:pharmacy'
  | 'complete'
  | 'unfinished'
  | 'abandoned'
  | 'no-visit'

export const PATIENT_JOURNEY_STATUS_OPTIONS: { value: PatientJourneyStatus, label: string }[] = [
  { value: 'in-progress', label: 'In progress' },
  { value: 'waiting:vitals', label: 'Waiting for vitals' },
  { value: 'waiting:vision', label: 'Waiting for vision' },
  { value: 'waiting:consults', label: 'Waiting for consult' },
  { value: 'waiting:dental', label: 'Waiting for dental' },
  { value: 'waiting:pharmacy', label: 'Waiting for pharmacy' },
  { value: 'complete', label: 'Visit complete' },
  { value: 'unfinished', label: 'Left unfinished (over 12 h)' },
  { value: 'abandoned', label: 'Abandoned' },
  { value: 'no-visit', label: 'No visit yet' },
]

/**
 * Whether a patient's latest visit has a status. "In progress" and "Waiting"
 * hold only for visits started within the last 12 hours (`isQueuedFor`); an
 * older visit with steps still to do is "unfinished" instead.
 */
export function matchesSinglePatientStatus(
  journey: Journey | null | undefined,
  visitDate: Date | string | null | undefined,
  status: PatientJourneyStatus,
  now = new Date(),
): boolean {
  if (status === 'no-visit')
    return !journey
  if (!journey)
    return false
  const abandoned = !!journey.abandoned
  const complete = !abandoned && nextStep(journey) === null
  switch (status) {
    case 'abandoned':
      return abandoned
    case 'complete':
      return complete
    case 'in-progress':
      return !abandoned && !complete && isRecentVisit(visitDate, now)
    case 'unfinished':
      return !abandoned && !complete && !isRecentVisit(visitDate, now)
    case 'waiting:vitals':
      return isQueuedFor(journey, visitDate, 'vitals', now)
    case 'waiting:vision':
      return isQueuedFor(journey, visitDate, 'vision', now)
    case 'waiting:consults':
      return isQueuedFor(journey, visitDate, 'consults', now)
    case 'waiting:dental':
      return isQueuedFor(journey, visitDate, 'dental', now)
    case 'waiting:pharmacy':
      return isQueuedFor(journey, visitDate, 'pharmacy', now)
  }
}

export function matchesPatientStatus(
  journey: Journey | null | undefined,
  visitDate: Date | string | null | undefined,
  selectedStatuses: readonly PatientJourneyStatus[] | null | undefined,
  now = new Date(),
): boolean {
  if (!selectedStatuses || selectedStatuses.length === 0)
    return true
  return selectedStatuses.some(status => matchesSinglePatientStatus(journey, visitDate, status, now))
}

