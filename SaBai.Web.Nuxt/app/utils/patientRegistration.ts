import type { SaBaiAPIEndpointsPatientsUpdatePatchRequest } from '@sabai/sdk/types'
import { CHILD_VITALS_MAX_AGE, PUBERTY_MAX_AGE, PUBERTY_MAX_ONSET_AGE, PUBERTY_SIGNS, toYesNo, yesNo } from './childVitals'
import { calculateAge } from './patient'
import { normalizeRegistrationRemarks } from './registrationRemarks'

/*
 * The registration fields of the edit patient form (upstream #528): the remarks,
 * scoliosis and pallor for a patient under 18, and the puberty milestones of
 * their gender for a patient aged 18 or under. The API stores them on the patient's earliest visit. Like the
 * vitals form, every answer is held as text ('' = unanswered, 'true'/'false' for
 * yes/no) so the form can be compared and drafted.
 */

/** The milestones the API accepts for each gender (it ignores the other gender's). */
export const REGISTRATION_PUBERTY_SIGNS = {
  male: ['voiceChange', 'pubarche'],
  female: ['menarche', 'thelarche'],
} as const

export type RegistrationPubertySign = 'voiceChange' | 'pubarche' | 'menarche' | 'thelarche'
export type RegistrationAgeKey = `${RegistrationPubertySign}Age`

export type PatientRegistrationValues =
  & Record<RegistrationPubertySign, string>
  & Record<RegistrationAgeKey, string>
  & { registrationRemarks: string, scoliosis: string, pallor: string }

/** The patient fields the registration values are read from. Cached patients from before #528 lack them. */
export interface PatientRegistrationRecord {
  registrationRemarks?: string | null
  scoliosis?: string | null
  pallor?: boolean | null
  voiceChange?: boolean | null
  voiceChangeAge?: number | null
  pubarche?: boolean | null
  pubarcheAge?: number | null
  menarche?: boolean | null
  menarcheAge?: number | null
  thelarche?: boolean | null
  thelarcheAge?: number | null
}

export const blankRegistration = (): PatientRegistrationValues => ({
  registrationRemarks: '',
  scoliosis: '',
  pallor: '',
  voiceChange: '',
  voiceChangeAge: '',
  pubarche: '',
  pubarcheAge: '',
  menarche: '',
  menarcheAge: '',
  thelarche: '',
  thelarcheAge: '',
})

export function registrationValues(patient: PatientRegistrationRecord | null | undefined): PatientRegistrationValues {
  const age = (value: number | null | undefined) => (value == null ? '' : String(value))
  return {
    registrationRemarks: patient?.registrationRemarks ?? '',
    scoliosis: patient?.scoliosis ?? '',
    pallor: yesNo(patient?.pallor),
    voiceChange: yesNo(patient?.voiceChange),
    voiceChangeAge: age(patient?.voiceChangeAge),
    pubarche: yesNo(patient?.pubarche),
    pubarcheAge: age(patient?.pubarcheAge),
    menarche: yesNo(patient?.menarche),
    menarcheAge: age(patient?.menarcheAge),
    thelarche: yesNo(patient?.thelarche),
    thelarcheAge: age(patient?.thelarcheAge),
  }
}

/** A stored draft as the current shape: unknown keys dropped, missing ones empty. */
export function normalizeRegistration(values: Partial<PatientRegistrationValues> | null | undefined): PatientRegistrationValues {
  const base = blankRegistration()
  const out = { ...base } as Record<string, string>
  for (const key of Object.keys(base)) {
    const value = (values as Record<string, unknown> | null | undefined)?.[key]
    if (typeof value === 'string')
      out[key] = value
  }
  return out as PatientRegistrationValues
}

/** Which registration fields are asked for a patient, by age. */
export interface RegistrationScreening {
  /** Scoliosis and pallor: under 18. */
  childVitals: boolean
  /** The puberty milestones: 18 or under. */
  puberty: boolean
}

/** Judged by the date of birth after the edit; nothing is asked while it is not a date. */
export function registrationScreening(dateOfBirth: string, asOf: Date | string = new Date()): RegistrationScreening {
  const born = dateOfBirth ? new Date(dateOfBirth) : null
  if (!born || Number.isNaN(born.getTime()))
    return { childVitals: false, puberty: false }
  const age = calculateAge(born, asOf)
  return { childVitals: age < CHILD_VITALS_MAX_AGE, puberty: age <= PUBERTY_MAX_AGE }
}

/** The milestones asked for a gender, with the labels the vitals form uses. */
export function registrationPubertySigns(gender: string) {
  if (gender !== 'male' && gender !== 'female')
    return []
  const allowed: readonly string[] = REGISTRATION_PUBERTY_SIGNS[gender]
  const labels = new Map([...PUBERTY_SIGNS.male, ...PUBERTY_SIGNS.female].map(s => [s.sign as string, s.label]))
  return allowed.map(sign => ({ sign: sign as RegistrationPubertySign, label: labels.get(sign) ?? sign }))
}

/** Per-field messages for the puberty ages; empty when they are all fine. */
export function registrationErrors(values: PatientRegistrationValues, gender: string, screening: RegistrationScreening): Partial<Record<RegistrationAgeKey, string>> {
  const errors: Partial<Record<RegistrationAgeKey, string>> = {}
  if (!screening.puberty)
    return errors
  for (const { sign } of registrationPubertySigns(gender)) {
    const age = values[`${sign}Age`].trim()
    if (values[sign] !== 'true' || age === '')
      continue
    const n = Number(age)
    if (!Number.isInteger(n) || n < 0 || n > PUBERTY_MAX_ONSET_AGE)
      errors[`${sign}Age`] = `Enter a whole number of years, 0 to ${PUBERTY_MAX_ONSET_AGE}`
  }
  return errors
}

export type RegistrationFields = Pick<SaBaiAPIEndpointsPatientsUpdatePatchRequest,
  | 'registrationRemarks' | 'scoliosis' | 'pallor'
  | 'voiceChange' | 'voiceChangeAge' | 'pubarche' | 'pubarcheAge'
  | 'menarche' | 'menarcheAge' | 'thelarche' | 'thelarcheAge'>

/**
 * The registration fields to send: only what changed from `saved` (the values
 * loaded from the patient), so an edit of the demographics alone never touches
 * the visit, and a patient cached before these fields existed does not have
 * blanks written over real answers. Omitted fields stay as they are; blank text
 * clears. An age is sent with its milestone only while that is "yes"; a
 * milestone left unanswered cannot be cleared (the API reads it as omitted).
 * Returns undefined when nothing changed.
 */
export function registrationChanges(
  values: PatientRegistrationValues,
  saved: PatientRegistrationValues,
  gender: string,
  screening: RegistrationScreening,
): RegistrationFields | undefined {
  const out: RegistrationFields = {}
  if (values.registrationRemarks.trim() !== saved.registrationRemarks.trim())
    out.registrationRemarks = normalizeRegistrationRemarks(values.registrationRemarks) ?? ''

  if (screening.childVitals) {
    if (values.scoliosis.trim() !== saved.scoliosis.trim())
      out.scoliosis = values.scoliosis.trim()
    if (values.pallor !== saved.pallor && values.pallor !== '')
      out.pallor = toYesNo(values.pallor)
  }
  if (screening.puberty) {
    for (const { sign } of registrationPubertySigns(gender)) {
      const ageKey = `${sign}Age` as const
      const flag = values[sign]
      const age = values[ageKey].trim()
      if (flag === saved[sign] && age === saved[ageKey].trim())
        continue
      if (flag === '')
        continue
      out[sign] = toYesNo(flag)
      if (flag === 'true' && age !== '')
        out[ageKey] = Number(age)
    }
  }
  return Object.keys(out).length > 0 ? out : undefined
}
