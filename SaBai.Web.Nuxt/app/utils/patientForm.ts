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

/** The required demographic fields. The identification and contact numbers are optional (the API allows leaving them out). */
const LABELS: Record<string, string> = {
  name: 'Name',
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

/** Every demographic field but the identification and contact numbers is required ("<label> is required."). */
export function validatePatientForm(values: PatientFormValues) {
  const errors: Partial<Record<keyof PatientFormValues, string>> = {}
  for (const key of Object.keys(LABELS) as (keyof PatientFormValues)[]) {
    if (!cleanKhmerText(String(values[key] ?? '')))
      errors[key] = `${LABELS[key]} is required.`
  }
  if (!/^[0-9]*$/.test(values.identificationNumber.trim()))
    errors.identificationNumber = "Use numbers only for the identification number. Leave it blank if unknown."
  if (!/^[0-9]*$/.test(values.contactNo.trim()))
    errors.contactNo = "Use numbers only for the phone number. Leave it blank if unknown."
  return errors
}

/** Moves focus to the first invalid field inside `root`. */
export function focusFirstInvalid(root?: HTMLElement | null) {
  nextTick(() => {
    const el = (root ?? document).querySelector<HTMLElement>('[aria-invalid="true"]')
    el?.focus()
  })
}
