import { describe, expect, it } from 'vitest'
import {
  buildVitalsFlowsheet,
  diagnosisNoteLines,
  emptyDiagnosisLine,
  encounters,
  formatChartDate,
  hasAnyRole,
  latestPastMedicalHistory,
  medicationHistory,
  patientReferrals,
  problemInForm,
  problemList,
  quickAddProblems,
  type ChartConsult,
  type ChartOrder,
  type FlowsheetVitals,
} from '~/utils/chart'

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
      { text: '150 / 95', abnormal: true, flag: { severity: 'warning', direction: 'high' } },
      { text: '120 / -', abnormal: false },
      { text: '118 / 76', abnormal: false },
    ])
  })

  it('carries the clinical flag\'s severity and direction on each marked cell', () => {
    const sheet = buildVitalsFlowsheet(visits, [
      blank('v1', { systolic: 85, diastolic: 55, temperature: 39.2, bloodGlucoseFasting: 8, hba1c: 5 }),
    ])
    const flag = (key: string) => sheet.rows.find(r => r.key === key)!.cells[0]!.flag
    expect(flag('bloodPressure')).toEqual({ severity: 'critical', direction: 'low' })
    expect(flag('temperature')).toEqual({ severity: 'critical', direction: 'high' })
    expect(flag('glucoseFasting')).toEqual({ severity: 'warning', direction: 'high' })
    expect(flag('hba1c')).toBeUndefined()
  })

  it('marks haemoglobin and child growth only when the patient is known', () => {
    const boy = { dateOfBirth: '2018-12-01', gender: 'male' }
    const record = [blank('v3', { hemocueCount: 7.5, height: 105, weight: 15 })]
    const flags = (patient?: typeof boy) =>
      Object.fromEntries(buildVitalsFlowsheet(visits, record, patient).rows.map(r => [r.key, r.cells[0]!.flag]))
    expect(flags(boy)).toMatchObject({
      haemoglobin: { severity: 'critical', direction: 'low' },
      height: { severity: 'warning', direction: 'low' },
      weight: { severity: 'warning', direction: 'low' },
    })
    expect(flags()).toMatchObject({ haemoglobin: undefined, height: undefined, weight: undefined })
  })

  it('flags fever only above the threshold', () => {
    const sheet = buildVitalsFlowsheet(visits, [blank('v1', { temperature: 37.5 }), blank('v3', { temperature: 38.2 })])
    const temp = sheet.rows.find(r => r.key === 'temperature')!
    expect(temp.cells.map(c => c?.abnormal)).toEqual([true, false])
  })

  it('flags tachycardia when heart rate is above 100 bpm', () => {
    const sheet = buildVitalsFlowsheet(visits, [blank('v1', { heartRate: 100 }), blank('v3', { heartRate: 101 })])
    const hr = sheet.rows.find(r => r.key === 'heartRate')!
    expect(hr.cells.map(c => c?.abnormal)).toEqual([true, false])
    expect(hr.cells[0]!.flag).toEqual({ severity: 'warning', direction: 'high' })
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

const consult = (id: string, visitId: string, date: string, over: Partial<ChartConsult> = {}): ChartConsult => ({
  id,
  visitId,
  date,
  pastMedicalHistory: null,
  treatmentPlan: null,
  referredFor: null,
  doctorNickname: 'Sam',
  diagnoses: [],
  ...over,
})

describe('problemList', () => {
  it('merges the same diagnosis across visits, case and spacing insensitively', () => {
    const list = problemList([
      consult('c1', 'v1', '2026-03-02T09:00:00Z', { diagnoses: [{ details: 'Hypertension', category: 'Cardiovascular' }] }),
      consult('c2', 'v2', '2026-07-15T09:00:00Z', { diagnoses: [{ details: '  hypertension ', category: 'Cardiovascular' }] }),
    ])
    expect(list).toEqual([
      { category: 'Cardiovascular', details: 'hypertension', visitCount: 2, lastRecorded: '2026-07-15T09:00:00Z' },
    ])
  })

  it('keeps the same details in another category apart', () => {
    const list = problemList([
      consult('c1', 'v1', '2026-03-02T09:00:00Z', {
        diagnoses: [{ details: 'Pain', category: 'Musculoskeletal' }, { details: 'Pain', category: null }],
      }),
    ])
    expect(list).toHaveLength(2)
  })

  it('counts a visit once even with two consults recording it', () => {
    const d = [{ details: 'Cough', category: 'Respiratory' }]
    const list = problemList([
      consult('c1', 'v1', '2026-03-02T09:00:00Z', { diagnoses: d }),
      consult('c2', 'v1', '2026-03-02T11:00:00Z', { diagnoses: d }),
    ])
    expect(list[0]!.visitCount).toBe(1)
  })

  it('lists the most recently recorded first and skips blank details', () => {
    const list = problemList([
      consult('c1', 'v1', '2026-03-02T09:00:00Z', { diagnoses: [{ details: 'Old', category: null }, { details: '  ', category: null }] }),
      consult('c2', 'v2', '2026-07-15T09:00:00Z', { diagnoses: [{ details: 'New', category: null }] }),
    ])
    expect(list.map(p => p.details)).toEqual(['New', 'Old'])
  })

  it('is empty without consults', () => {
    expect(problemList([])).toEqual([])
  })
})

describe('latestPastMedicalHistory', () => {
  it('takes the most recent non-blank history with its date and doctor', () => {
    const result = latestPastMedicalHistory([
      consult('c1', 'v1', '2026-03-02T09:00:00Z', { pastMedicalHistory: 'Asthma', doctorNickname: 'Ann' }),
      consult('c2', 'v2', '2026-07-15T09:00:00Z', { pastMedicalHistory: '  Asthma, TB 2019 ', doctorNickname: 'Bo' }),
      consult('c3', 'v3', '2026-12-08T09:00:00Z', { pastMedicalHistory: '   ' }),
    ])
    expect(result).toEqual({ text: 'Asthma, TB 2019', date: '2026-07-15T09:00:00Z', doctorNickname: 'Bo' })
  })

  it('is null when none was written', () => {
    expect(latestPastMedicalHistory([consult('c1', 'v1', '2026-03-02T09:00:00Z')])).toBeNull()
    expect(latestPastMedicalHistory([])).toBeNull()
  })
})

describe('encounters', () => {
  it('has one entry per visit, newest first, with its consults newest first', () => {
    const result = encounters(visits, [
      consult('c1', 'v2', '2026-07-15T09:00:00Z', { treatmentPlan: ' Rest ', referredFor: 'X-ray' }),
      consult('c2', 'v2', '2026-07-15T12:00:00Z'),
      consult('c9', 'unknown', '2026-07-15T12:00:00Z'),
    ])
    expect(result.map(e => e.visit.id)).toEqual(['v3', 'v2', 'v1'])
    expect(result[0]!.consults).toEqual([])
    expect(result[1]!.consults.map(c => c.id)).toEqual(['c2', 'c1'])
    expect(result[1]!.consults[1]).toMatchObject({ plan: 'Rest', referredFor: 'X-ray', doctorNickname: 'Sam' })
  })
})

describe('medicationHistory', () => {
  const order = (id: string, consultId: string, createdAt: string, status: ChartOrder['status'] = 'DISPENSED'): ChartOrder => ({
    id,
    consultId,
    activeIngredientName: 'Paracetamol',
    unitOfMeasurement: 'tablet',
    quantity: 10,
    status,
    dosageInstructions: '1 tablet twice daily',
    dispensedAt: null,
    createdAt,
  })
  const consults = [consult('c1', 'v1', '2026-03-02T09:00:00Z'), consult('c2', 'v2', '2026-07-15T09:00:00Z')]

  it('keeps only the patients own orders, newest first, with the visit date', () => {
    const result = medicationHistory(
      [order('o1', 'c1', '2026-03-02T10:00:00Z'), order('o2', 'c2', '2026-07-15T10:00:00Z'), order('o3', 'other', '2026-08-01T10:00:00Z')],
      consults,
      visits,
    )
    expect(result.map(o => o.id)).toEqual(['o2', 'o1'])
    expect(result[0]).toMatchObject({ visitId: 'v2', visitDate: '2026-07-15T09:00:00Z' })
  })

  it('leaves cancelled orders out unless asked', () => {
    const orders = [order('o1', 'c1', '2026-03-02T10:00:00Z', 'CANCELLED'), order('o2', 'c1', '2026-03-02T11:00:00Z', 'PENDING')]
    expect(medicationHistory(orders, consults, visits).map(o => o.id)).toEqual(['o2'])
    expect(medicationHistory(orders, consults, visits, { includeCancelled: true })).toHaveLength(2)
  })
})

describe('patientReferrals', () => {
  it('filters to the patient, newest first', () => {
    const r = (id: string, patientId: string, createdAt: string) => ({
      id, patientId, createdAt, referredFor: 'Eye', referralState: 'New', referralSummary: null,
    })
    const result = patientReferrals([r('a', 'p1', '2026-01-01T00:00:00Z'), r('b', 'p2', '2026-02-01T00:00:00Z'), r('c', 'p1', '2026-03-01T00:00:00Z')], 'p1')
    expect(result.map(x => x.id)).toEqual(['c', 'a'])
  })
})

describe('problemInForm', () => {
  const problem = { category: 'Cardiovascular' as const, details: 'Hypertension' }

  it('matches the same category and details ignoring case and spaces', () => {
    expect(problemInForm(problem, [{ category: 'Cardiovascular', details: '  hypertension ' }])).toBe(true)
  })

  it('needs both the category and the details to match', () => {
    expect(problemInForm(problem, [{ category: 'Endocrine', details: 'Hypertension' }])).toBe(false)
    expect(problemInForm(problem, [{ category: 'Cardiovascular', details: 'Hypertension stage 2' }])).toBe(false)
    expect(problemInForm(problem, [{ category: '', details: '' }])).toBe(false)
  })

  it('matches an uncategorised problem against a line with no category', () => {
    expect(problemInForm({ category: null, details: 'Fatigue' }, [{ category: '', details: 'fatigue' }])).toBe(true)
    expect(problemInForm({ category: null, details: 'Fatigue' }, [{ category: 'Others', details: 'fatigue' }])).toBe(false)
  })
})

describe('emptyDiagnosisLine', () => {
  it('returns the first line with no category and no details', () => {
    expect(emptyDiagnosisLine([{ category: 'Eye', details: '' }, { category: '', details: '  ' }, { category: '', details: '' }])).toBe(1)
  })

  it('is -1 when every line has something in it', () => {
    expect(emptyDiagnosisLine([{ category: 'Eye', details: '' }, { category: '', details: 'Cough' }])).toBe(-1)
    expect(emptyDiagnosisLine([])).toBe(-1)
  })
})

describe('quickAddProblems', () => {
  const list = Array.from({ length: 10 }, (_, i) => i)

  it('keeps the first 8 unless all are asked for', () => {
    expect(quickAddProblems(list, false)).toEqual(list.slice(0, 8))
    expect(quickAddProblems(list, true)).toEqual(list)
    expect(quickAddProblems(list.slice(0, 3), false)).toEqual([0, 1, 2])
  })
})

describe('diagnosisNoteLines', () => {
  it('leaves a short diagnosis name alone', () => {
    expect(diagnosisNoteLines('GERD')).toBeNull()
    expect(diagnosisNoteLines('  Hypertension - poorly controlled  ')).toBeNull()
  })

  it('breaks a long one-line note before each dash, keeping the dash', () => {
    const note = '63yo housewife Epigastric pain x 4 years - Reports as "chronic gastritis" - Takes medicine all the time but not improving - Occurs 3-4 times a month'
    expect(diagnosisNoteLines(note)).toEqual([
      '63yo housewife Epigastric pain x 4 years',
      '- Reports as "chronic gastritis"',
      '- Takes medicine all the time but not improving',
      '- Occurs 3-4 times a month',
    ])
  })

  it('keeps the lines a note was written over and drops blank ones', () => {
    expect(diagnosisNoteLines('Cough x 2 weeks\n\n- no fever\r\n- no weight loss')).toEqual([
      'Cough x 2 weeks',
      '- no fever',
      '- no weight loss',
    ])
  })

  it('treats a long note without dashes as one line', () => {
    const note = 'a'.repeat(81)
    expect(diagnosisNoteLines(note)).toEqual([note])
  })
})
