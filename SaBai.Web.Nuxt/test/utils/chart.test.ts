import { describe, expect, it } from 'vitest'
import { buildVitalsFlowsheet, formatChartDate, hasAnyRole, type FlowsheetVitals } from '~/utils/chart'

const blank = (visitId: string, over: Partial<FlowsheetVitals> = {}): FlowsheetVitals => ({
  visitId,
  height: null,
  weight: null,
  temperature: null,
  systolic: null,
  diastolic: null,
  heartRate: null,
  hemocueCount: null,
  bloodGlucoseNonFasting: null,
  bloodGlucoseFasting: null,
  hba1c: null,
  ...over,
})

const visits = [
  { id: 'v1', date: '2026-03-02T09:00:00Z' },
  { id: 'v3', date: '2026-12-08T09:00:00Z' },
  { id: 'v2', date: '2026-07-15T09:00:00Z' },
]

describe('formatChartDate', () => {
  it('is day, short month, year', () => {
    expect(formatChartDate('2026-12-08T09:00:00Z')).toBe('8 Dec 2026')
  })
})

describe('hasAnyRole', () => {
  it('matches any allowed role', () => {
    expect(hasAnyRole(['nurse'], ['doctor', 'nurse'])).toBe(true)
    expect(hasAnyRole(['pharmacist'], ['doctor', 'nurse'])).toBe(false)
    expect(hasAnyRole(undefined, ['doctor'])).toBe(false)
  })
})

describe('buildVitalsFlowsheet', () => {
  it('has a column per visit with vitals, newest first', () => {
    const sheet = buildVitalsFlowsheet(visits, [blank('v1', { weight: 60 }), blank('v3', { weight: 62 })])
    expect(sheet.columns.map(c => c.visitId)).toEqual(['v3', 'v1'])
    expect(sheet.columns[0]!.label).toBe('8 Dec 2026')
  })

  it('ignores vitals of unknown visits and handles no data', () => {
    expect(buildVitalsFlowsheet(visits, [blank('zzz', { weight: 5 })])).toEqual({ columns: [], rows: [] })
    expect(buildVitalsFlowsheet([], [])).toEqual({ columns: [], rows: [] })
  })

  it('omits rows without any value and keeps null cells for gaps', () => {
    const sheet = buildVitalsFlowsheet(visits, [blank('v1', { weight: 60 }), blank('v3', { weight: 62, heartRate: 80 })])
    expect(sheet.rows.map(r => r.key)).toEqual(['weight', 'heartRate'])
    expect(sheet.rows[1]!.cells).toEqual([{ text: '80', abnormal: false }, null])
  })

  it('computes BMI only when height and weight are both known', () => {
    const sheet = buildVitalsFlowsheet(visits, [
      blank('v1', { weight: 60 }),
      blank('v3', { height: 160, weight: 64 }),
    ])
    const bmi = sheet.rows.find(r => r.key === 'bmi')!
    expect(bmi.cells).toEqual([{ text: '25.0', abnormal: false }, null])
  })

  it('formats blood pressure and flags it with the existing rules', () => {
    const sheet = buildVitalsFlowsheet(visits, [
      blank('v1', { systolic: 118, diastolic: 76 }),
      blank('v3', { systolic: 150, diastolic: 95 }),
      blank('v2', { systolic: 120 }),
    ])
    const bp = sheet.rows.find(r => r.key === 'bloodPressure')!
    expect(bp.cells).toEqual([
      { text: '150 / 95', abnormal: true },
      { text: '120 / -', abnormal: false },
      { text: '118 / 76', abnormal: false },
    ])
  })

  it('flags fever only above the threshold', () => {
    const sheet = buildVitalsFlowsheet(visits, [blank('v1', { temperature: 37.5 }), blank('v3', { temperature: 38.2 })])
    const temp = sheet.rows.find(r => r.key === 'temperature')!
    expect(temp.cells.map(c => c?.abnormal)).toEqual([true, false])
  })

  it('shows a zero reading rather than treating it as missing', () => {
    const sheet = buildVitalsFlowsheet(visits, [blank('v1', { hba1c: 0 })])
    expect(sheet.rows.map(r => r.key)).toEqual(['hba1c'])
  })

  it('keeps the row order: anthropometrics, BP, pulse, temperature, labs', () => {
    const all = blank('v1', {
      height: 150, weight: 50, systolic: 110, diastolic: 70, heartRate: 70, temperature: 36.8,
      hemocueCount: 12, bloodGlucoseFasting: 5, bloodGlucoseNonFasting: 6, hba1c: 5.5,
    })
    expect(buildVitalsFlowsheet(visits, [all]).rows.map(r => r.key)).toEqual([
      'height', 'weight', 'bmi', 'bloodPressure', 'heartRate', 'temperature',
      'haemoglobin', 'glucoseFasting', 'glucoseNonFasting', 'hba1c',
    ])
  })
})
