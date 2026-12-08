import { cleanKhmerText } from './khmer'

export interface PatientFormValues {
  name: string
  identificationNumber: string
  contactNo: string
  gender: '' | 'male' | 'female'
  drugAllergy: string
  dateOfBirth: string
  hasPoorCard: boolean
  hasBS2Card: boolean
  hasSabaiCard: boolean
  tags: string[]
}

/** The required demographic fields. The identification number is optional (the API allows leaving it out). */
const LABELS: Record<string, string> = {
  name: 'Name',
  contactNo: 'Contact number',
  gender: 'Gender',
  drugAllergy: 'Drug allergy',
  dateOfBirth: 'Date of birth',
}

export const blankPatientForm = (): PatientFormValues => ({
  name: '',
  identificationNumber: '',
  contactNo: '',
  gender: '',
  drugAllergy: '',
  dateOfBirth: '',
  hasPoorCard: false,
  hasBS2Card: false,
  hasSabaiCard: false,
  tags: [],
})

/** Every demographic field but the identification number is required ("<label> is required."). */
export function validatePatientForm(values: PatientFormValues) {
  const errors: Partial<Record<keyof PatientFormValues, string>> = {}
  for (const key of Object.keys(LABELS) as (keyof PatientFormValues)[]) {
    if (!cleanKhmerText(String(values[key] ?? '')))
      errors[key] = `${LABELS[key]} is required.`
  }
  return errors
}

/** Moves focus to the first invalid field inside `root`. */
export function focusFirstInvalid(root?: HTMLElement | null) {
  nextTick(() => {
    const el = (root ?? document).querySelector<HTMLElement>('[aria-invalid="true"]')
    el?.focus()
  })
}
