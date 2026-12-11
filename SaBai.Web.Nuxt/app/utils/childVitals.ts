import type { ChildVitalsFields, PubertyFields, VitalsChildVitals, VitalsPuberty } from '~/offline/mutations/visitRecords'

/*
 * Child vitals (pallor, scoliosis …) and the puberty assessment are recorded on
 * the registration form for children (on the first visit's vitals record). The
 * form keeps every answer as text ('' =
 * unanswered, 'true'/'false' for yes/no) so it can be compared and drafted
 * like the rest of the form.
 */

/** Child vitals are offered for patients younger than this (years, at the visit). */
export const CHILD_VITALS_MAX_AGE = 18
/** The puberty assessment is offered from this age (years, at the visit) … */
export const PUBERTY_MIN_AGE = 8
/** … up to and including this one. */
export const PUBERTY_MAX_AGE = 18

/** Oldest age of onset the form accepts: well past the end of puberty. */
export const PUBERTY_MAX_ONSET_AGE = 25

export const showChildVitals = (age: number) => age < CHILD_VITALS_MAX_AGE
export const showPuberty = (age: number) => age >= PUBERTY_MIN_AGE && age <= PUBERTY_MAX_AGE

export interface ChildVitalsValues {
  grossMotor: string
  redReflex: string
  scoliosis: string
  pallor: string
  oralCavity: string
  heart: string
  abdomen: string
  lungs: string
  hernialOrifices: string
}

export type PubertySign = 'pubarche' | 'thelarche' | 'menarche' | 'voiceChange' | 'testicularGrowth'

export type PubertyValues = Record<PubertySign, string> & Record<`${PubertySign}Age`, string> & { additionalNotes: string }

export const blankChildVitals = (): ChildVitalsValues => ({
  grossMotor: '',
  redReflex: '',
  scoliosis: '',
  pallor: '',
  oralCavity: '',
  heart: '',
  abdomen: '',
  lungs: '',
  hernialOrifices: '',
})

export const blankPuberty = (): PubertyValues => ({
  pubarche: '',
  pubarcheAge: '',
  thelarche: '',
  thelarcheAge: '',
  menarche: '',
  menarcheAge: '',
  voiceChange: '',
  voiceChangeAge: '',
  testicularGrowth: '',
  testicularGrowthAge: '',
  additionalNotes: '',
})

/** The signs asked about for a patient: pubic hair for everyone, then those for their sex. */
export const PUBERTY_SIGNS: Record<'female' | 'male', { sign: PubertySign, label: string }[]> = {
  female: [
    { sign: 'pubarche', label: 'Pubarche (pubic hair)' },
    { sign: 'thelarche', label: 'Thelarche (breast development)' },
    { sign: 'menarche', label: 'Menarche (first period)' },
  ],
  male: [
    { sign: 'pubarche', label: 'Pubarche (pubic hair)' },
    { sign: 'voiceChange', label: 'Voice change' },
    { sign: 'testicularGrowth', label: 'Testicular growth' },
  ],
}

export const pubertySignsFor = (gender: string) => PUBERTY_SIGNS[gender === 'female' ? 'female' : 'male']

const text = (value: string | null | undefined) => value ?? ''
/** Yes/No answers held as 'true'/'false' text. */
export const YES_NO_TEXT_OPTIONS = [{ label: 'Yes', value: 'true' }, { label: 'No', value: 'false' }]

export const yesNo = (value: boolean | null | undefined) => (value === true ? 'true' : value === false ? 'false' : '')
export const toYesNo = (value: string) => (value === 'true' ? true : value === 'false' ? false : null)

export function childVitalsValues(record: VitalsChildVitals | null | undefined): ChildVitalsValues {
  return {
    grossMotor: text(record?.grossMotor),
    redReflex: text(record?.redReflex),
    scoliosis: text(record?.scoliosis),
    pallor: yesNo(record?.pallor),
    oralCavity: text(record?.oralCavity),
    heart: text(record?.heart),
    abdomen: text(record?.abdomen),
    lungs: text(record?.lungs),
    hernialOrifices: text(record?.hernialOrifices),
  }
}

export function pubertyValues(record: VitalsPuberty | null | undefined): PubertyValues {
  const age = (value: number | null | undefined) => (value == null ? '' : String(value))
  return {
    pubarche: yesNo(record?.pubarche),
    pubarcheAge: age(record?.pubarcheAge),
    thelarche: yesNo(record?.thelarche),
    thelarcheAge: age(record?.thelarcheAge),
    menarche: yesNo(record?.menarche),
    menarcheAge: age(record?.menarcheAge),
    voiceChange: yesNo(record?.voiceChange),
    voiceChangeAge: age(record?.voiceChangeAge),
    testicularGrowth: yesNo(record?.testicularGrowth),
    testicularGrowthAge: age(record?.testicularGrowthAge),
    additionalNotes: text(record?.additionalNotes),
  }
}

/** True when nothing was answered. */
export const isBlank = (values: object) => Object.values(values).every(v => v === '')

/** The request fields: an unanswered item is omitted (a PATCH leaves it as it is). */
export function childVitalsFields(values: ChildVitalsValues): ChildVitalsFields {
  const free = (v: string) => v.trim() || null
  return {
    grossMotor: free(values.grossMotor),
    redReflex: free(values.redReflex),
    scoliosis: free(values.scoliosis),
    pallor: toYesNo(values.pallor),
    oralCavity: free(values.oralCavity),
    heart: free(values.heart),
    abdomen: free(values.abdomen),
    lungs: free(values.lungs),
    hernialOrifices: free(values.hernialOrifices),
  }
}

/** The request fields. An age is only sent while its sign is "yes" (the API refuses one next to "no"). */
export function pubertyFields(values: PubertyValues): PubertyFields {
  const signs: PubertySign[] = ['pubarche', 'thelarche', 'menarche', 'voiceChange', 'testicularGrowth']
  const fields: Record<string, boolean | number | string | null> = {}
  for (const sign of signs) {
    const flag = toYesNo(values[sign])
    const age = values[`${sign}Age`].trim()
    fields[sign] = flag
    fields[`${sign}Age`] = flag === true && age !== '' ? Number(age) : null
  }
  fields.additionalNotes = values.additionalNotes.trim() || null
  return fields as PubertyFields
}

/** Per-field messages for the puberty ages; empty when they are all fine. */
export function pubertyErrors(values: PubertyValues): Partial<Record<`${PubertySign}Age`, string>> {
  const errors: Partial<Record<`${PubertySign}Age`, string>> = {}
  for (const sign of ['pubarche', 'thelarche', 'menarche', 'voiceChange', 'testicularGrowth'] as const) {
    const age = values[`${sign}Age`].trim()
    // An age is only asked for (and sent) while its sign is "yes".
    if (values[sign] !== 'true' || age === '')
      continue
    const n = Number(age)
    if (!Number.isInteger(n) || n < 0 || n > PUBERTY_MAX_ONSET_AGE)
      errors[`${sign}Age`] = `Enter a whole number of years, 0 to ${PUBERTY_MAX_ONSET_AGE}`
  }
  return errors
}
