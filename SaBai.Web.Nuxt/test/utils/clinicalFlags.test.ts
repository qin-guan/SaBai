import { describe, expect, it } from 'vitest'
import { clinicalFlags, hasScoliosis } from '~/utils/clinicalFlags'

const adult = { age: 40, gender: 'female' }
const labels = (...args: Parameters<typeof clinicalFlags>) => clinicalFlags(...args).map(f => f.label)

describe('clinical flags', () => {
  it('flags nothing for normal or missing records', () => {
    expect(clinicalFlags(null, null, adult)).toEqual([])
    expect(labels({ systolic: 118, diastolic: 76, temperature: 36.8, hemocueCount: 13, hba1c: 5.2, diabetesMellitus: false }, { pallor: false, scoliosis: 'None' }, adult)).toEqual([])
  })

  it('flags pallor and scoliosis from child vitals, ignoring "normal" notes', () => {
    expect(labels(null, { pallor: true, scoliosis: 'mild right curve' }, { age: 12, gender: 'male' })).toEqual(['Pallor', 'Scoliosis'])
    for (const note of ['', ' ', 'none', 'Normal.', 'NAD', 'nil', 'no'])
      expect(hasScoliosis(note)).toBe(false)
    expect(hasScoliosis('No scoliosis but kyphosis')).toBe(true)
  })

  it('flags high and low blood pressure (low only for adults)', () => {
    expect(clinicalFlags({ systolic: 150, diastolic: 95 }, null, adult)[0]).toMatchObject({ label: 'High blood pressure', detail: '150/95 mmHg' })
    expect(labels({ systolic: 132, diastolic: 78 }, null, adult)).toEqual(['Raised blood pressure'])
    expect(labels({ systolic: 85, diastolic: 55 }, null, adult)).toEqual(['Low blood pressure'])
    expect(labels({ systolic: 85, diastolic: 55 }, null, { age: 9, gender: 'male' })).toEqual([])
  })

  it('flags diabetes history and high glucose readings', () => {
    expect(labels({ diabetesMellitus: true }, null, adult)).toEqual(['Diabetes'])
    expect(clinicalFlags({ bloodGlucoseFasting: 7.4, hba1c: 6.8 }, null, adult)[0]!.detail).toBe('fasting glucose 7.4 mmol/L, HbA1c 6.8%')
  })

  it('flags low haemoglobin by age and sex, and fever', () => {
    expect(labels({ hemocueCount: 12.5 }, null, { age: 30, gender: 'male' })).toEqual(['Low haemoglobin'])
    expect(labels({ hemocueCount: 12.5 }, null, adult)).toEqual([])
    expect(labels({ temperature: 38.4 }, null, adult)).toEqual(['Fever'])
  })
})
