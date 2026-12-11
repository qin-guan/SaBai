import { describe, expect, it } from 'vitest'
import {
  changedReferralParts,
  consultReferralRows,
  isConsultReferred,
  REFERRAL_TYPE_OPTIONS,
  withStartedReferral,
  inReferralStatusGroup,
  isAdultAt,
  isReferralStepStarted,
  matchesReferral,
  referralFormValues,
  referralStepPayload,
  referralStepSummary,
  validateReferralMoney,
  REFERRAL_CATEGORIES,
  REFERRAL_CATEGORY_OPTIONS,
  REFERRAL_STATE_LABELS,
  REFERRAL_STATE_OPTIONS,
  REFERRAL_STATES,
  referralStateBadgeClass,
  referralStatusGroupOf,
  sortReferralsByPriority,
  REFERRAL_PIPELINE_GROUPS,
  REFERRAL_SUMMARY_MAX_LENGTH,
  UNASSIGNED_PN_ON_RUN_KEY,
  UNSCHEDULED_RUN_KEY,
  type ReferralListItem,
} from '~/utils/referral'

const sampleReferral: ReferralListItem = {
  id: '01930000-0000-7000-8000-000000000001',
  consultId: '01930000-0000-7000-8000-000000000010',
  doctorId: '01930000-0000-7000-8000-000000000099',
  patientId: '01930000-0000-7000-8000-000000000042',
  patientName: 'Sokha Chan',
  patientDisplayId: 'SB0042',
  hasPhoto: true,
  villageCodeId: '01930000-0000-7000-8000-000000000002',
  villageCode: 'SB',
  villageColorHex: '#2563eb',
  referredFor: 'Diagnostic',
  referralNotes: 'Suspected arrhythmia, needs ECG at provincial hospital',
  referralState: 'New',
  referralOutcome: null,
  createdAt: '2026-11-10T08:00:00Z',
  consultDate: '2026-11-10T07:45:00Z',
  tags: [],
  referredToId: null,
  amountPaidUsd: null,
  amountPaidRiels: null,
  memberWhoPaidId: null,
  memberOnRunId: null,
  referralSummary: 'Suspected arrhythmia',
  referralRunId: null,
  runDate: null,
  runTime: null,
}

describe('referral constants & options', () => {
  it('defines referral states in lifecycle order', () => {
    expect(REFERRAL_STATES).toEqual([
      'New',
      'Seen',
      'Outgoing',
      'Completed',
      'CompletedSuccess',
      'CompletedFailure',
      'None',
    ])
  })

  it('maps every state to a human-readable label in options', () => {
    expect(REFERRAL_STATE_OPTIONS).toHaveLength(REFERRAL_STATES.length)
    for (const opt of REFERRAL_STATE_OPTIONS) {
      expect(opt.label).toBe(REFERRAL_STATE_LABELS[opt.value])
    }
    expect(REFERRAL_STATE_LABELS.CompletedSuccess).toBe('Completed (success)')
    expect(REFERRAL_STATE_LABELS.CompletedFailure).toBe('Completed (failure)')
  })

  it('defines referral categories including AdvancedVision label hint', () => {
    expect(REFERRAL_CATEGORIES).toContain('Not Referred')
    expect(REFERRAL_CATEGORIES).toContain('Diagnostic')
    expect(REFERRAL_CATEGORIES).toContain('Acute')
    expect(REFERRAL_CATEGORIES).toContain('Chronic')
    expect(REFERRAL_CATEGORIES).toContain('AdvancedVision')
    expect(REFERRAL_CATEGORIES).toContain('Others')

    const advancedVisionOpt = REFERRAL_CATEGORY_OPTIONS.find(o => o.value === 'AdvancedVision')
    expect(advancedVisionOpt?.label).toBe('Advanced vision (within clinic)')
  })

  it('returns valid badge classes for each state using clinical tokens', () => {
    for (const state of REFERRAL_STATES) {
      const cls = referralStateBadgeClass(state)
      expect(cls).toBeTypeOf('string')
      expect(cls.length).toBeGreaterThan(0)
    }
    expect(referralStateBadgeClass('New')).toContain('text-warning')
    expect(referralStateBadgeClass('Seen')).toContain('bg-accent')
    // In progress, like Seen: the band-blue look is kept for panel headers.
    expect(referralStateBadgeClass('Outgoing')).toContain('bg-accent')
    expect(referralStateBadgeClass('Completed')).toContain('text-success')
    expect(referralStateBadgeClass('CompletedSuccess')).toContain('text-success')
    expect(referralStateBadgeClass('CompletedFailure')).toContain('text-destructive')
    expect(referralStateBadgeClass('None')).toContain('text-muted-foreground')
  })
})

describe('matchesReferral filtering', () => {
  it('matches all when no filter is applied', () => {
    expect(matchesReferral(sampleReferral, {})).toBe(true)
    expect(matchesReferral(sampleReferral, { search: '' })).toBe(true)
  })

  it('filters by patient name (case-insensitive)', () => {
    expect(matchesReferral(sampleReferral, { search: 'sokha' })).toBe(true)
    expect(matchesReferral(sampleReferral, { search: 'CHAN' })).toBe(true)
    expect(matchesReferral(sampleReferral, { search: 'Dara' })).toBe(false)
  })

  it('filters by formatted patient code', () => {
    expect(matchesReferral(sampleReferral, { search: 'SB0042' })).toBe(true)
    expect(matchesReferral(sampleReferral, { search: 'sb0042' })).toBe(true)
    expect(matchesReferral(sampleReferral, { search: 'SB0099' })).toBe(false)
  })

  it('filters by referred reason and notes', () => {
    expect(matchesReferral(sampleReferral, { search: 'Diagnostic' })).toBe(true)
    expect(matchesReferral(sampleReferral, { search: 'arrhythmia' })).toBe(true)
    expect(matchesReferral(sampleReferral, { search: 'provincial hospital' })).toBe(true)
    expect(matchesReferral(sampleReferral, { search: 'fracture' })).toBe(false)
  })

  it('filters by outcome when outcome is present', () => {
    const withOutcome = { ...sampleReferral, referralOutcome: 'Seen by cardiologist, prescribed beta-blocker' }
    expect(matchesReferral(withOutcome, { search: 'cardiologist' })).toBe(true)
    expect(matchesReferral(withOutcome, { search: 'beta-blocker' })).toBe(true)
  })

  it('filters by villageCodeId', () => {
    expect(matchesReferral(sampleReferral, { villageCodeId: '01930000-0000-7000-8000-000000000002' })).toBe(true)
    expect(matchesReferral(sampleReferral, { villageCodeId: '01930000-0000-7000-8000-000000000099' })).toBe(false)
  })

  it('filters by PN assigned for the run (memberOnRunId and unassigned)', () => {
    const assigned: ReferralListItem = { ...sampleReferral, memberOnRunId: 'pn-1' }
    expect(matchesReferral(assigned, { memberOnRunId: 'pn-1' })).toBe(true)
    expect(matchesReferral(assigned, { memberOnRunId: 'pn-2' })).toBe(false)
    expect(matchesReferral(assigned, { memberOnRunId: UNASSIGNED_PN_ON_RUN_KEY })).toBe(false)

    expect(matchesReferral(sampleReferral, { memberOnRunId: 'pn-1' })).toBe(false)
    expect(matchesReferral(sampleReferral, { memberOnRunId: UNASSIGNED_PN_ON_RUN_KEY })).toBe(true)
    expect(matchesReferral(sampleReferral, { memberOnRunId: null })).toBe(true)
  })

  it('filters by referralState and multiselect referralStates', () => {
    expect(matchesReferral(sampleReferral, { referralState: 'New' })).toBe(true)
    expect(matchesReferral(sampleReferral, { referralState: 'Completed' })).toBe(false)
    expect(matchesReferral(sampleReferral, { referralStates: ['New', 'Seen'] })).toBe(true)
    expect(matchesReferral(sampleReferral, { referralStates: ['Completed', 'Outgoing'] })).toBe(false)
  })

  it('filters by patient tags (any and all modes) and matches tags in search', () => {
    const withTags: ReferralListItem = { ...sampleReferral, tags: ['Diabetic', 'Follow-Up'] }
    expect(matchesReferral(withTags, { tags: ['diabetic', 'Pediatric'], tagMatchMode: 'any' })).toBe(true)
    expect(matchesReferral(withTags, { tags: ['diabetic', 'Pediatric'], tagMatchMode: 'all' })).toBe(false)
    expect(matchesReferral(withTags, { tags: ['diabetic', 'follow-up'], tagMatchMode: 'all' })).toBe(true)
    expect(matchesReferral(withTags, { search: 'Follow-Up' })).toBe(true)
  })

  it('supports Khmer numerals and zero-width spaces', () => {
    // ៤២ is 42 in Khmer numerals
    expect(matchesReferral(sampleReferral, { search: 'SB០0៤២' })).toBe(true)
    // with zero width space
    expect(matchesReferral(sampleReferral, { search: 'Sokha\u200BChan' })).toBe(true)
  })
})

import { calculateAge } from '../../app/utils/patient'
import {
  ADULT_AGE,
  GUARDIANS_CONTACTED_LABELS,
  MAX_RIELS,
  REFERRAL_SERVICE_CLASS_LABELS,
  USD_AMOUNT_PATTERN,
} from '../../app/utils/referral'

describe('referrals overhaul helpers', () => {
  it('computes age as of the referral date for minor/adult guardian check', () => {
    const dob = '2008-10-15T00:00:00Z'
    expect(calculateAge(dob, '2026-10-14T00:00:00Z')).toBe(17)
    expect(calculateAge(dob, '2026-10-15T00:00:00Z')).toBe(ADULT_AGE)
  })

  it('validates USD amounts up to 2 decimal places', () => {
    expect(USD_AMOUNT_PATTERN.test('0')).toBe(true)
    expect(USD_AMOUNT_PATTERN.test('25.50')).toBe(true)
    expect(USD_AMOUNT_PATTERN.test('99999999.99')).toBe(true)
    expect(USD_AMOUNT_PATTERN.test('12.345')).toBe(false)
    expect(USD_AMOUNT_PATTERN.test('-5')).toBe(false)
    expect(USD_AMOUNT_PATTERN.test('abc')).toBe(false)
  })

  it('exposes labels for service classes and guardians contacted and max riels', () => {
    expect(REFERRAL_SERVICE_CLASS_LABELS.ImagingDiagnostics).toBe('Imaging/diagnostics')
    expect(GUARDIANS_CONTACTED_LABELS.NotApplicable).toBe('Not applicable')
    expect(MAX_RIELS).toBe(2_147_483_647)
  })
})

describe('referral board lanes', () => {
  it('runs New → Seen → Outgoing → Completed, with None outside the flow', () => {
    expect(REFERRAL_PIPELINE_GROUPS.map(g => g.key)).toEqual(['New', 'Seen', 'Outgoing', 'Completed'])
  })

  it('puts every state in exactly one lane', () => {
    for (const state of REFERRAL_STATES)
      expect(inReferralStatusGroup(state, referralStatusGroupOf(state))).toBe(true)
    expect(referralStatusGroupOf('CompletedSuccess')).toBe('Completed')
    expect(referralStatusGroupOf('CompletedFailure')).toBe('Completed')
    expect(referralStatusGroupOf('None')).toBe('None')
  })
})

describe('sortReferralsByPriority', () => {
  it('puts urgent first, then early, keeping list order within each', () => {
    const items = [
      { id: 'a', priority: null },
      { id: 'b', priority: 'Urgent' },
      { id: 'c', priority: 'Routine' },
      { id: 'd', priority: 'Early' },
      { id: 'e', priority: 'Urgent' },
      { id: 'f' },
    ] as const
    expect(sortReferralsByPriority(items).map(i => i.id)).toEqual(['b', 'e', 'd', 'a', 'c', 'f'])
    expect(items[0].id).toBe('a')
  })
})

describe('referral workflow form', () => {
  const blank = referralFormValues({ referralState: 'New' })
  const names = { partner: (id: string) => (id === 'p1' ? 'Kantha Bopha' : undefined), member: (id: string) => (id === 'u1' ? 'Sokha' : undefined) }

  it('fills blanks for anything not recorded', () => {
    expect(blank.status.referralState).toBe('New')
    expect(blank.booth.referredToId).toBe('')
    expect(blank.money.amountPaidUsd).toBe('')
    expect(blank.party.followUp).toBe(false)
    expect(referralFormValues({ amountPaidUsd: 12.5, amountPaidRiels: 4000 }).money).toMatchObject({ amountPaidUsd: '12.5', amountPaidRiels: '4000' })
  })

  it('lists only the parts that changed, in page order', () => {
    const edited = structuredClone(blank)
    edited.outcome.referralOutcome = 'Seen'
    edited.status.referralState = 'Seen'
    expect(changedReferralParts(edited, blank)).toEqual(['status', 'outcome'])
    expect(changedReferralParts(blank, structuredClone(blank))).toEqual([])
  })

  it('trims text, sends blanks as null and converts amounts', () => {
    const values = structuredClone(blank)
    values.booth.remarksAtBooth = '  call first  '
    values.booth.descriptionOfService = '   '
    values.money.amountPaidUsd = '12.50'
    expect(referralStepPayload('booth', values, { isAdult: false })).toMatchObject({
      remarksAtBooth: 'call first',
      descriptionOfService: null,
      referredToId: null,
      guardiansContacted: 'No',
    })
    expect(referralStepPayload('booth', values, { isAdult: true }).guardiansContacted).toBe('NotApplicable')
    expect(referralStepPayload('money', values, { isAdult: false })).toEqual({ amountPaidUsd: 12.5, amountPaidRiels: null, memberWhoPaidId: null })
  })

  it('validates payment amounts but allows blanks', () => {
    expect(validateReferralMoney(blank.money)).toEqual({})
    expect(validateReferralMoney({ ...blank.money, amountPaidUsd: '12.555' }).amountPaidUsd).toBeTruthy()
    expect(validateReferralMoney({ ...blank.money, amountPaidRiels: '12.5' }).amountPaidRiels).toBeTruthy()
    expect(validateReferralMoney({ ...blank.money, amountPaidUsd: '12.55', amountPaidRiels: '40000' })).toEqual({})
  })

  it('summarises each step', () => {
    const values = structuredClone(blank)
    expect(isReferralStepStarted('booth', values)).toBe(false)
    expect(referralStepSummary('booth', values, names)).toBe('Not recorded yet')
    values.booth.referredToId = 'p1'
    values.booth.classOfService = 'ChronicManagement'
    values.money.amountPaidRiels = '40000'
    values.party.presentAtReferralParty = true
    values.party.memberOnRunId = 'u1'
    expect(referralStepSummary('booth', values, names)).toBe('Kantha Bopha, Chronic management')
    expect(referralStepSummary('money', values, names)).toBe('40,000 riels')
    expect(referralStepSummary('party', values, names)).toBe('Attended, Run by Sokha')
  })

  it('knows adults and status groups', () => {
    expect(isAdultAt('2000-01-01', '2026-01-01')).toBe(true)
    expect(isAdultAt('2015-01-01', '2026-01-01')).toBe(false)
    expect(isAdultAt(undefined, '2026-01-01')).toBe(false)
    expect(inReferralStatusGroup('CompletedFailure', 'Completed')).toBe(true)
    expect(inReferralStatusGroup('New', 'Completed')).toBe(false)
    expect(inReferralStatusGroup('None', null)).toBe(true)
  })
})

describe('referral summary and run', () => {
  it('searches the summary', () => {
    expect(matchesReferral({ ...sampleReferral, referralSummary: 'Needs echocardiogram' }, { search: 'echocardiogram' })).toBe(true)
    expect(matchesReferral({ ...sampleReferral, referralSummary: null }, { search: 'echocardiogram' })).toBe(false)
  })

  it('caps the summary at what the API takes', () => {
    expect(REFERRAL_SUMMARY_MAX_LENGTH).toBe(255)
  })

  it('filters by scheduled run and by unscheduled', () => {
    const scheduled: ReferralListItem = { ...sampleReferral, referralRunId: 'run-1', runDate: '2026-12-08', runTime: '09:00:00' }
    expect(matchesReferral(scheduled, { referralRunId: 'run-1' })).toBe(true)
    expect(matchesReferral(scheduled, { referralRunId: 'run-2' })).toBe(false)
    expect(matchesReferral(scheduled, { referralRunId: UNSCHEDULED_RUN_KEY })).toBe(false)
    expect(matchesReferral(sampleReferral, { referralRunId: UNSCHEDULED_RUN_KEY })).toBe(true)
    expect(matchesReferral(sampleReferral, { referralRunId: 'run-1' })).toBe(false)
    expect(matchesReferral(sampleReferral, { referralRunId: null })).toBe(true)
  })
})

describe('consultReferralRows', () => {
  const consult = { consultId: 'c1', referredFor: 'Cataract', referralSummary: 'Summary', referralNotes: 'Notes' }

  it('lists every referral of the consult with its state', () => {
    const rows = consultReferralRows(consult, [
      { id: 'r1', referredFor: 'Cataract', referralState: 'Seen', referralSummary: null, referralNotes: 'n' },
      { id: 'r2', referredFor: 'ENT', referralState: 'New', referralSummary: 's', referralNotes: null },
    ])
    expect(rows).toEqual([
      { id: 'r1', referredFor: 'Cataract', stateKey: 'Seen', summary: null, notes: 'n' },
      { id: 'r2', referredFor: 'ENT', stateKey: 'New', summary: 's', notes: null },
    ])
  })

  it('falls back to the consult\'s own referral fields, without a state', () => {
    for (const none of [undefined, []]) {
      expect(consultReferralRows(consult, none)).toEqual([
        { id: 'c1', referredFor: 'Cataract', stateKey: null, summary: 'Summary', notes: 'Notes' },
      ])
    }
  })

  it('is empty for a consult that was not referred', () => {
    expect(consultReferralRows({ consultId: 'c1', referredFor: null }, undefined)).toEqual([])
  })
})

describe('starting a referral from a saved consult', () => {
  it('knows a consult saved as not referred', () => {
    expect(isConsultReferred(null)).toBe(false)
    expect(isConsultReferred('  ')).toBe(false)
    expect(isConsultReferred('Not Referred')).toBe(false)
    expect(isConsultReferred('not referred')).toBe(false)
    expect(isConsultReferred('Diagnostic')).toBe(true)
  })

  it('offers every referral type but "Not referred"', () => {
    expect(REFERRAL_TYPE_OPTIONS.map(o => o.value)).not.toContain('Not Referred')
    expect(REFERRAL_TYPE_OPTIONS.map(o => o.value)).toContain('Diagnostic')
  })

  it('records the referral on a consult saved as not referred', () => {
    const consult = { id: 'c1', referredFor: null, referralSummary: null, referralNotes: null }
    expect(withStartedReferral(consult, { consultId: 'c1', referredFor: 'Chronic', referralSummary: ' Diabetes review ', referralNotes: 'HbA1c' }))
      .toEqual({ id: 'c1', referredFor: 'Chronic', referralSummary: 'Diabetes review', referralNotes: 'HbA1c' })
  })

  it('leaves a consult that already names a referral, and other consults, as they are', () => {
    const referred = { id: 'c1', referredFor: 'Diagnostic', referralSummary: 'Chest X-ray', referralNotes: null }
    const other = { id: 'c2', referredFor: null }
    const started = { consultId: 'c1', referredFor: 'Acute', referralSummary: 'Wound care' }
    expect(withStartedReferral(referred, started)).toBe(referred)
    expect(withStartedReferral(other, started)).toBe(other)
  })
})
