import { describe, expect, it } from 'vitest'
import { blankPatientForm, validatePatientForm } from '~/utils/patientForm'

const filled = () => ({
  ...blankPatientForm(),
  name: 'Sok Dara',
  contactNo: '012 345 678',
  gender: 'male' as const,
  drugAllergy: 'None',
  dateOfBirth: '1990-05-05',
})

describe('validatePatientForm', () => {
  it('accepts a patient without an identification number', () => {
    expect(validatePatientForm(filled())).toEqual({})
    expect(validatePatientForm({ ...filled(), identificationNumber: '   ' })).toEqual({})
  })

  it('accepts a patient without a contact number', () => {
    expect(validatePatientForm({ ...filled(), contactNo: '' })).toEqual({})
    expect(validatePatientForm({ ...filled(), contactNo: '   ' })).toEqual({})
  })

  it('still requires the other demographic fields', () => {
    expect(validatePatientForm(blankPatientForm())).toEqual({
      name: 'Name is required.',
      gender: 'Gender is required.',
      drugAllergy: 'Drug allergy is required.',
      dateOfBirth: 'Date of birth is required.',
    })
  })
})
