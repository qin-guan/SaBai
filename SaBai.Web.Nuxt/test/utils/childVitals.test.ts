import { describe, expect, it } from 'vitest'
import {
  blankChildVitals,
  blankPuberty,
  childVitalsFields,
  childVitalsValues,
  isBlank,
  pubertyErrors,
  pubertyFields,
  pubertySignsFor,
  pubertyValues,
  showChildVitals,
  showPuberty,
} from '~/utils/childVitals'

describe('child vitals mapping', () => {
  it('maps no record to an unanswered form', () => {
    expect(childVitalsValues(null)).toEqual(blankChildVitals())
    expect(pubertyValues(undefined)).toEqual(blankPuberty())
    expect(isBlank(blankChildVitals())).toBe(true)
  })

  it('round-trips pallor and scoliosis', () => {
    const values = childVitalsValues({
      id: 'c', vitalsId: 'v', grossMotor: null, redReflex: null, scoliosis: 'mild right curve', pallor: false,
      oralCavity: null, heart: 'normal', abdomen: null, lungs: null, hernialOrifices: null,
    })
    expect(values).toMatchObject({ scoliosis: 'mild right curve', pallor: 'false', heart: 'normal', lungs: '' })
    expect(childVitalsFields(values)).toMatchObject({ scoliosis: 'mild right curve', pallor: false, heart: 'normal', lungs: null })
    expect(childVitalsFields({ ...blankChildVitals(), pallor: 'true' }).pallor).toBe(true)
    expect(childVitalsFields(blankChildVitals()).pallor).toBeNull()
  })

  it('only sends an onset age next to a "yes"', () => {
    const fields = pubertyFields({
      ...blankPuberty(), pubarche: 'true', pubarcheAge: '10', menarche: 'false', menarcheAge: '12', thelarcheAge: '9',
    })
    expect(fields).toMatchObject({ pubarche: true, pubarcheAge: 10, menarche: false, menarcheAge: null, thelarche: null, thelarcheAge: null })
  })

  it('checks onset ages only for the signs that are "yes"', () => {
    expect(pubertyErrors({ ...blankPuberty(), pubarche: 'true', pubarcheAge: '10' })).toEqual({})
    expect(pubertyErrors({ ...blankPuberty(), pubarche: 'false', pubarcheAge: '999' })).toEqual({})
    expect(Object.keys(pubertyErrors({ ...blankPuberty(), pubarche: 'true', pubarcheAge: '99' }))).toEqual(['pubarcheAge'])
    expect(Object.keys(pubertyErrors({ ...blankPuberty(), menarche: 'true', menarcheAge: '10.5' }))).toEqual(['menarcheAge'])
  })

  it('asks the signs that fit the patient and the age', () => {
    expect(pubertySignsFor('female').map(s => s.sign)).toEqual(['pubarche', 'thelarche', 'menarche'])
    expect(pubertySignsFor('male').map(s => s.sign)).toEqual(['pubarche', 'voiceChange', 'testicularGrowth'])
    expect(showChildVitals(5)).toBe(true)
    expect(showChildVitals(18)).toBe(true)
    expect(showChildVitals(19)).toBe(false)
    expect(showPuberty(7)).toBe(false)
    expect(showPuberty(8)).toBe(true)
    expect(showPuberty(18)).toBe(true)
    expect(showPuberty(19)).toBe(false)
  })
})
