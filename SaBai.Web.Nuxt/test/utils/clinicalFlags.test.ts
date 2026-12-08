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

  it('flags high blood pressure, raised blood pressure and hypotension (90/60 or below, any age)', () => {
    expect(clinicalFlags({ systolic: 150, diastolic: 95 }, null, adult)[0]).toMatchObject({ label: 'High blood pressure', detail: '150/95 mmHg' })
    expect(labels({ systolic: 132, diastolic: 78 }, null, adult)).toEqual(['Raised blood pressure'])
    expect(labels({ systolic: 85, diastolic: 55 }, null, adult)).toEqual(['Hypotension'])
    expect(labels({ systolic: 90, diastolic: 70 }, null, adult)).toEqual(['Hypotension'])
    expect(labels({ systolic: 100, diastolic: 60 }, null, adult)).toEqual(['Hypotension'])
    expect(labels({ systolic: 91, diastolic: 61 }, null, adult)).toEqual([])
    expect(labels({ systolic: 85, diastolic: 55 }, null, { age: 9, gender: 'male' })).toEqual(['Hypotension'])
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

  it('flags fever above 37.5 only', () => {
    expect(labels({ temperature: 37.5 }, null, adult)).toEqual([])
    expect(labels({ temperature: 37.6 }, null, adult)).toEqual(['Fever'])
  })

  it('flags height and weight below the CDC 3rd percentile once the age in months is known', () => {
    const boy = { age: 8, gender: 'male', ageMonths: 96 } // P3 at 8y: about 116 cm, 20 kg
    expect(labels({ height: 105, weight: 15 }, null, boy)).toEqual(['Low height', 'Low weight'])
    expect(clinicalFlags({ height: 105 }, null, boy)[0]!.detail).toBe('105 cm, below CDC 3rd percentile')
    expect(labels({ height: 130, weight: 28 }, null, boy)).toEqual([])
    // no age in months, no check; off-chart ages are not judged
    expect(labels({ height: 105, weight: 15 }, null, { age: 8, gender: 'male' })).toEqual([])
    expect(labels({ height: 60, weight: 5 }, null, { age: 1, gender: 'male', ageMonths: 12 })).toEqual([])
    // girls use their own table (79.9 cm is the boys' cut-off at 24 months, 78.4 cm the girls')
    expect(labels({ height: 79 }, null, { age: 2, gender: 'male', ageMonths: 24 })).toEqual(['Low height'])
    expect(labels({ height: 79 }, null, { age: 2, gender: 'female', ageMonths: 24 })).toEqual([])
    expect(labels({ height: 112 }, null, { age: 8, gender: 'female', ageMonths: 96 })).toEqual(['Low height'])
  })
})
