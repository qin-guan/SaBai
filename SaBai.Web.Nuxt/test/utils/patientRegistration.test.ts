import { describe, expect, it } from 'vitest'
import {
  blankRegistration,
  normalizeRegistration,
  registrationChanges,
  registrationErrors,
  registrationPubertySigns,
  registrationScreening,
  registrationValues,
} from '~/utils/patientRegistration'

const asOf = new Date('2026-12-08T00:00:00Z')
const child = { childVitals: true, puberty: true }
const adult = { childVitals: false, puberty: false }

describe('registrationValues', () => {
  it('reads the fields of the patient record', () => {
    const values = registrationValues({
      registrationRemarks: 'Walked 5 km',
      scoliosis: 'None',
      pallor: false,
      menarche: true,
      menarcheAge: 12,
      thelarche: false,
    })
    expect(values).toMatchObject({ registrationRemarks: 'Walked 5 km', scoliosis: 'None', pallor: 'false', menarche: 'true', menarcheAge: '12', thelarche: 'false', thelarcheAge: '' })
  })

  it('a patient cached before the fields existed reads as all unanswered', () => {
    expect(registrationValues({})).toEqual(blankRegistration())
    expect(registrationValues(null)).toEqual(blankRegistration())
  })

  it('normalizes an older draft: unknown keys dropped, missing ones empty', () => {
    const normalized = normalizeRegistration({ scoliosis: 'Mild', other: 'x' } as never)
    expect(normalized).toEqual({ ...blankRegistration(), scoliosis: 'Mild' })
  })
})

describe('who is asked what', () => {
  it('scoliosis and pallor are asked under 18, puberty up to and including 18, by the date of birth', () => {
    expect(registrationScreening('2010-12-09T00:00:00Z', asOf)).toEqual(child)
    expect(registrationScreening('2008-12-09T00:00:00Z', asOf)).toEqual(child)
    expect(registrationScreening('2008-12-08T00:00:00Z', asOf)).toEqual({ childVitals: false, puberty: true })
    expect(registrationScreening('2007-12-09T00:00:00Z', asOf)).toEqual({ childVitals: false, puberty: true })
    expect(registrationScreening('2007-12-08T00:00:00Z', asOf)).toEqual(adult)
    expect(registrationScreening('', asOf)).toEqual(adult)
  })

  it('asks the milestones of the gender only, with the vitals form labels', () => {
    expect(registrationPubertySigns('male').map(s => s.sign)).toEqual(['voiceChange', 'pubarche'])
    expect(registrationPubertySigns('female').map(s => s.sign)).toEqual(['menarche', 'thelarche'])
    expect(registrationPubertySigns('male')[0]!.label).toBe('Voice change')
    expect(registrationPubertySigns('')).toEqual([])
  })

  it('checks the ages of milestones answered yes', () => {
    const values = { ...blankRegistration(), menarche: 'true', menarcheAge: '40', thelarche: 'false', thelarcheAge: '99' }
    expect(registrationErrors(values, 'female', child)).toEqual({ menarcheAge: expect.stringContaining('0 to 25') })
    expect(registrationErrors(values, 'female', adult)).toEqual({})
    expect(registrationErrors({ ...values, menarcheAge: '12' }, 'female', child)).toEqual({})
    expect(registrationErrors({ ...values, menarcheAge: '12.5' }, 'female', child)).toHaveProperty('menarcheAge')
  })
})

describe('registrationChanges', () => {
  const saved = registrationValues({ registrationRemarks: 'old', scoliosis: 'None', pallor: false })

  it('sends nothing when nothing changed', () => {
    expect(registrationChanges({ ...saved }, saved, 'male', child)).toBeUndefined()
    expect(registrationChanges({ ...saved, registrationRemarks: ' old ' }, saved, 'male', child)).toBeUndefined()
  })

  it('sends only what changed; blank text clears', () => {
    expect(registrationChanges({ ...saved, registrationRemarks: ' new ' }, saved, 'male', child)).toEqual({ registrationRemarks: 'new' })
    expect(registrationChanges({ ...saved, registrationRemarks: '' }, saved, 'male', child)).toEqual({ registrationRemarks: '' })
    expect(registrationChanges({ ...saved, scoliosis: 'Mild', pallor: 'true' }, saved, 'male', child)).toEqual({ scoliosis: 'Mild', pallor: true })
  })

  it('sends an age with its milestone only while it is yes, for the patient\'s gender only', () => {
    const values = { ...saved, voiceChange: 'true', voiceChangeAge: '13', pubarche: 'false', pubarcheAge: '9', menarche: 'true', menarcheAge: '12' }
    expect(registrationChanges(values, saved, 'male', child)).toEqual({ voiceChange: true, voiceChangeAge: 13, pubarche: false })
    expect(registrationChanges(values, saved, 'female', child)).toEqual({ menarche: true, menarcheAge: 12 })
  })

  it('leaves scoliosis, pallor and puberty out for an adult, but keeps the remarks', () => {
    const values = { ...saved, registrationRemarks: 'x', scoliosis: 'Mild', pallor: 'true', voiceChange: 'true' }
    expect(registrationChanges(values, saved, 'male', adult)).toEqual({ registrationRemarks: 'x' })
  })

  it('keeps puberty but not scoliosis or pallor at 18', () => {
    const values = { ...saved, scoliosis: 'Mild', pallor: 'true', voiceChange: 'true', voiceChangeAge: '14' }
    expect(registrationChanges(values, saved, 'male', { childVitals: false, puberty: true })).toEqual({ voiceChange: true, voiceChangeAge: 14 })
  })

  it('a patient cached without the fields does not get blanks written over real answers', () => {
    // The form was loaded from a record that lacked the fields, and nothing was typed.
    const loaded = registrationValues({})
    expect(registrationChanges({ ...loaded }, loaded, 'female', child)).toBeUndefined()
  })
})
