import { describe, expect, it } from 'vitest'
import {
  normalizeRegistrationRemarks,
  REGISTRATION_REMARKS_MAX_LENGTH,
  registrationRemarksOf,
} from '~/utils/registrationRemarks'

describe('normalizeRegistrationRemarks', () => {
  it('trims and keeps text, including line breaks inside', () => {
    expect(normalizeRegistrationRemarks('  Came with mother\nCough  ')).toBe('Came with mother\nCough')
  })

  it('turns blank, whitespace-only, null and undefined into null', () => {
    expect(normalizeRegistrationRemarks('')).toBeNull()
    expect(normalizeRegistrationRemarks('  \n ')).toBeNull()
    expect(normalizeRegistrationRemarks(null)).toBeNull()
    expect(normalizeRegistrationRemarks(undefined)).toBeNull()
  })

  it('has the API limit', () => {
    expect(REGISTRATION_REMARKS_MAX_LENGTH).toBe(2000)
  })
})

describe('registrationRemarksOf (visit summary)', () => {
  it('returns the remarks of a visit that has them', () => {
    expect(registrationRemarksOf({ registrationRemarks: 'Needs interpreter' })).toBe('Needs interpreter')
  })

  it('is null for null remarks and for visits cached before the field existed', () => {
    expect(registrationRemarksOf({ registrationRemarks: null })).toBeNull()
    expect(registrationRemarksOf({})).toBeNull()
    expect(registrationRemarksOf(undefined)).toBeNull()
  })
})
