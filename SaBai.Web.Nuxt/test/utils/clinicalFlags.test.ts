import { describe, expect, it } from 'vitest'
import { BLOOD_PRESSURE_FLAG_LABELS, clinicalFlags, flaggedVitalFields, flaggedVitalMarks, flagMarkCode, flagMarkSpoken, hasScoliosis } from '~/utils/clinicalFlags'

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
    expect(clinicalFlags({ systolic: 160, diastolic: 100 }, null, adult)[0]).toMatchObject({ label: 'High blood pressure', detail: '160/100 mmHg' })
    expect(labels({ systolic: 142, diastolic: 78 }, null, adult)).toEqual(['Raised blood pressure'])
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

  it('flags tachycardia when heart rate is above 100 bpm', () => {
    expect(labels({ heartRate: 100 }, null, adult)).toEqual([])
    expect(clinicalFlags({ heartRate: 101 }, null, adult)[0]).toMatchObject({
      label: 'Tachycardia',
      detail: '101 bpm (above 100)',
      severity: 'warning',
      direction: 'high',
    })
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

  describe('severity tiers', () => {
    const severity = (vitals: Parameters<typeof clinicalFlags>[0], context = adult, child: Parameters<typeof clinicalFlags>[1] = null) =>
      clinicalFlags(vitals, child, context).map(f => `${f.label}:${f.severity}`)

    it('makes blood pressure critical only from 180 systolic or 120 diastolic', () => {
      expect(severity({ systolic: 179, diastolic: 119 })).toEqual(['High blood pressure:warning'])
      expect(severity({ systolic: 180, diastolic: 80 })).toEqual(['High blood pressure:critical'])
      expect(severity({ systolic: 150, diastolic: 120 })).toEqual(['High blood pressure:critical'])
      expect(severity({ systolic: 142, diastolic: 78 })).toEqual(['Raised blood pressure:warning'])
    })

    it('makes hypotension critical on systolic, a warning on diastolic alone', () => {
      expect(severity({ systolic: 90, diastolic: 70 })).toEqual(['Hypotension:critical'])
      expect(severity({ systolic: 85, diastolic: 55 })).toEqual(['Hypotension:critical'])
      expect(severity({ systolic: 100, diastolic: 60 })).toEqual(['Hypotension:warning'])
    })

    it('makes glucose critical from 16.7 mmol/L on either reading; diabetes history is a warning', () => {
      expect(severity({ bloodGlucoseFasting: 16.6 })).toEqual(['High blood glucose:warning'])
      expect(severity({ bloodGlucoseFasting: 16.7 })).toEqual(['High blood glucose:critical'])
      expect(severity({ bloodGlucoseNonFasting: 16.6 })).toEqual(['High blood glucose:warning'])
      expect(severity({ bloodGlucoseNonFasting: 16.7 })).toEqual(['High blood glucose:critical'])
      expect(severity({ hba1c: 12 })).toEqual(['High blood glucose:warning'])
      expect(severity({ diabetesMellitus: true })).toEqual(['Diabetes:warning'])
    })

    it('makes haemoglobin critical below 8 g/dL (7 under age 5)', () => {
      expect(severity({ hemocueCount: 7.9 })).toEqual(['Low haemoglobin:critical'])
      expect(severity({ hemocueCount: 8 })).toEqual(['Low haemoglobin:warning'])
      const toddler = { age: 3, gender: 'male' }
      expect(severity({ hemocueCount: 6.9 }, toddler)).toEqual(['Low haemoglobin:critical'])
      expect(severity({ hemocueCount: 7 }, toddler)).toEqual(['Low haemoglobin:warning'])
    })

    it('makes fever critical from 39.0 °C', () => {
      expect(severity({ temperature: 38.9 })).toEqual(['Fever:warning'])
      expect(severity({ temperature: 39.0 })).toEqual(['Fever:critical'])
    })

    it('keeps pallor, scoliosis, tachycardia, low height and low weight as warnings', () => {
      expect(severity(null, adult, { pallor: true, scoliosis: 'curve' })).toEqual(['Pallor:warning', 'Scoliosis:warning'])
      expect(severity({ heartRate: 120 })).toEqual(['Tachycardia:warning'])
      expect(severity({ height: 105, weight: 15 }, { age: 8, gender: 'male', ageMonths: 96 })).toEqual(['Low height:warning', 'Low weight:warning'])
    })
  })

  describe('flaggedVitalFields', () => {
    it('maps flags to vitals cells with their severity', () => {
      const flags = clinicalFlags({ systolic: 185, diastolic: 90, temperature: 38, hemocueCount: 7.5 }, null, adult)
      expect(flaggedVitalFields(flags)).toEqual({ bloodPressure: 'critical', temperature: 'warning', hemocueCount: 'critical' })
    })

    it('marks only the glucose readings that are over their limit, and the worst severity wins', () => {
      const flags = clinicalFlags({ bloodGlucoseFasting: 17, bloodGlucoseNonFasting: 12, hba1c: 7, diabetesMellitus: true }, null, adult)
      expect(flaggedVitalFields(flags)).toEqual({
        bloodGlucoseFasting: 'critical',
        bloodGlucoseNonFasting: 'warning',
        hba1c: 'warning',
        diabetesMellitus: 'warning',
      })
      expect(flaggedVitalFields([
        { label: 'a', severity: 'warning', fields: { height: 'warning' } },
        { label: 'b', severity: 'critical', fields: { height: 'critical' } },
        { label: 'c', severity: 'warning', fields: { height: 'warning' } },
      ])).toEqual({ height: 'critical' })
    })

    it('is empty when nothing is flagged', () => {
      expect(flaggedVitalFields([])).toEqual({})
      expect(flaggedVitalFields(clinicalFlags({ systolic: 118, diastolic: 76 }, null, adult))).toEqual({})
    })
  })

  describe('direction', () => {
    const marks = (vitals: Parameters<typeof clinicalFlags>[0], context: Parameters<typeof clinicalFlags>[2] = adult) =>
      flaggedVitalMarks(clinicalFlags(vitals, null, context))

    it('marks high and raised blood pressure high, hypotension low', () => {
      expect(marks({ systolic: 150, diastolic: 95 })).toEqual({ bloodPressure: { severity: 'warning', direction: 'high' } })
      expect(marks({ systolic: 142, diastolic: 78 })).toEqual({ bloodPressure: { severity: 'warning', direction: 'high' } })
      expect(marks({ systolic: 185, diastolic: 90 })).toEqual({ bloodPressure: { severity: 'critical', direction: 'high' } })
      expect(marks({ systolic: 100, diastolic: 60 })).toEqual({ bloodPressure: { severity: 'warning', direction: 'low' } })
      expect(marks({ systolic: 85, diastolic: 55 })).toEqual({ bloodPressure: { severity: 'critical', direction: 'low' } })
    })

    it('marks glucose, HbA1c, fever and tachycardia high, haemoglobin low', () => {
      expect(marks({ bloodGlucoseFasting: 17, bloodGlucoseNonFasting: 12, hba1c: 7, temperature: 38, heartRate: 110, hemocueCount: 7.5 })).toEqual({
        bloodGlucoseFasting: { severity: 'critical', direction: 'high' },
        bloodGlucoseNonFasting: { severity: 'warning', direction: 'high' },
        hba1c: { severity: 'warning', direction: 'high' },
        temperature: { severity: 'warning', direction: 'high' },
        heartRate: { severity: 'warning', direction: 'high' },
        hemocueCount: { severity: 'critical', direction: 'low' },
      })
    })

    it('marks a child below the 3rd percentile low', () => {
      expect(marks({ height: 105, weight: 15 }, { age: 8, gender: 'male', ageMonths: 96 })).toEqual({
        height: { severity: 'warning', direction: 'low' },
        weight: { severity: 'warning', direction: 'low' },
      })
    })

    it('gives no direction to findings that are not a reading', () => {
      expect(marks({ diabetesMellitus: true })).toEqual({ diabetesMellitus: { severity: 'warning' } })
      expect(clinicalFlags(null, { pallor: true, scoliosis: 'curve' }, adult).map(f => f.direction)).toEqual([undefined, undefined])
    })

    it('keeps the direction of the worst flag on a cell', () => {
      expect(flaggedVitalMarks([
        { label: 'a', severity: 'warning', fields: { height: 'warning' }, direction: 'high' },
        { label: 'b', severity: 'critical', fields: { height: 'critical' }, direction: 'low' },
        { label: 'c', severity: 'warning', fields: { height: 'warning' }, direction: 'high' },
      ])).toEqual({ height: { severity: 'critical', direction: 'low' } })
    })
  })

  describe('result flag notation', () => {
    it('is H / L, doubled when critical, and ! without a direction', () => {
      expect(flagMarkCode({ severity: 'warning', direction: 'high' })).toBe('H')
      expect(flagMarkCode({ severity: 'warning', direction: 'low' })).toBe('L')
      expect(flagMarkCode({ severity: 'critical', direction: 'high' })).toBe('HH')
      expect(flagMarkCode({ severity: 'critical', direction: 'low' })).toBe('LL')
      expect(flagMarkCode({ severity: 'warning' })).toBe('!')
      expect(flagMarkCode({ severity: 'critical' })).toBe('!!')
    })

    it('is spoken in words', () => {
      expect(flagMarkSpoken({ severity: 'warning', direction: 'high' })).toBe('high')
      expect(flagMarkSpoken({ severity: 'critical', direction: 'low' })).toBe('critically low')
      expect(flagMarkSpoken({ severity: 'warning' })).toBe('abnormal')
      expect(flagMarkSpoken({ severity: 'critical' })).toBe('critically abnormal')
    })
  })

  it('names each blood pressure category as the flags do', () => {
    expect(clinicalFlags({ systolic: 160, diastolic: 100 }, null, adult)[0]!.label).toBe(BLOOD_PRESSURE_FLAG_LABELS.HTN)
    expect(clinicalFlags({ systolic: 142, diastolic: 78 }, null, adult)[0]!.label).toBe(BLOOD_PRESSURE_FLAG_LABELS['Pre-HTN'])
    expect(clinicalFlags({ systolic: 85, diastolic: 55 }, null, adult)[0]!.label).toBe(BLOOD_PRESSURE_FLAG_LABELS.Hypotension)
  })
})
