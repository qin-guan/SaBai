import { QueryClient } from '@tanstack/vue-query'
import { describe, expect, it } from 'vitest'
import {
  createReferral,
  createReferralRun,
  deleteReferralPartner,
  deleteReferralRun,
  recordPnRepayment,
  reversePnLedgerEntry,
  sortReferralPartners,
  updateReferralBooth,
  updateReferralPartner,
  updateReferralParty,
  updateReferralRun,
  updateReferralRunDetails,
  updateReferralState,
  type PnLedgerData,
  type ReferralDetail,
  type ReferralListEntry,
  type ReferralPartner,
  type ReferralRun,
} from '~/offline/mutations/referrals'
import type { VisitConsult } from '~/offline/mutations/visitRecords'
import { queryKeys } from '~/utils/api'

const consultId = '01930000-0000-7000-8000-000000000010'
const referralId = '01930000-0000-7000-8000-000000000001'

const context = {
  patientId: '01930000-0000-7000-8000-000000000042',
  patientName: 'Sokha Chan',
  hasPhoto: false,
  villageCodeId: '01930000-0000-7000-8000-000000000002',
  villageCode: 'SB',
  villageColorHex: '#2563eb',
  doctorId: '01930000-0000-7000-8000-000000000099',
  doctorNickname: 'Lim',
  consultDate: '2026-11-10T07:45:00Z',
}

const createVars = { id: referralId, consultId, referredFor: 'Diagnostic', referralNotes: null, context }

describe('referral optimistic edits', () => {
  it('a referral made offline shows in the list, the consult list and opens', () => {
    const qc = new QueryClient()
    qc.setQueryData<ReferralListEntry[]>(queryKeys.referrals(), [])
    createReferral.optimistic!(createVars, qc)
    createReferral.optimistic!(createVars, qc)

    expect(qc.getQueryData<ReferralListEntry[]>(queryKeys.referrals())).toHaveLength(1)
    expect(qc.getQueryData<ReferralListEntry[]>(queryKeys.referrals())![0]).toMatchObject({ id: referralId, patientName: 'Sokha Chan', referralState: 'New' })
    expect(qc.getQueryData(queryKeys.referralsByConsult(consultId))).toHaveLength(1)
    expect(qc.getQueryData<ReferralDetail>(queryKeys.referral(referralId))).toMatchObject({ doctorNickname: 'Lim', followUp: false })
  })

  it('without context only the consult list is edited', () => {
    const qc = new QueryClient()
    createReferral.optimistic!({ ...createVars, context: undefined }, qc)
    expect(qc.getQueryData(queryKeys.referralsByConsult(consultId))).toHaveLength(1)
    expect(qc.getQueryData(queryKeys.referrals())).toBeUndefined()
    expect(qc.getQueryData(queryKeys.referral(referralId))).toBeUndefined()
  })

  it('a status change reaches the detail, the list and the consult list without touching the old objects', () => {
    const qc = new QueryClient()
    qc.setQueryData<ReferralListEntry[]>(queryKeys.referrals(), [])
    createReferral.optimistic!(createVars, qc)
    const before = qc.getQueryData<ReferralListEntry[]>(queryKeys.referrals())!
    updateReferralState.optimistic!({ id: referralId, referralState: 'Seen' }, qc)
    updateReferralState.optimistic!({ id: referralId, referralState: 'Seen' }, qc)

    expect(before[0]!.referralState).toBe('New')
    expect(qc.getQueryData<ReferralListEntry[]>(queryKeys.referrals())![0]!.referralState).toBe('Seen')
    expect(qc.getQueryData<ReferralDetail>(queryKeys.referral(referralId))!.referralState).toBe('Seen')
    expect(qc.getQueryData<ReferralListEntry[]>(queryKeys.referralsByConsult(consultId))![0]!.referralState).toBe('Seen')
  })

  it('a booth edit sets the booth fields on the detail only', () => {
    const qc = new QueryClient()
    createReferral.optimistic!(createVars, qc)
    updateReferralBooth.optimistic!({
      id: referralId,
      referredToId: 'p1',
      memberInChargeId: null,
      guardiansContacted: 'No',
      classOfService: 'ChronicManagement',
      descriptionOfService: 'Echo',
      patientSummaryFromScreening: null,
      remarksAtBooth: null,
    }, qc)
    expect(qc.getQueryData<ReferralDetail>(queryKeys.referral(referralId))).toMatchObject({ referredToId: 'p1', classOfService: 'ChronicManagement' })
    expect(updateReferralBooth.recordIds!({ id: referralId, referredToId: 'p1' } as never)).toEqual([referralId])
    expect(updateReferralBooth.dependsOn!({ id: referralId, referredToId: 'p1' } as never)).toEqual(['p1'])
  })

  it('a party edit updates memberOnRunId on both the detail and the list', () => {
    const qc = new QueryClient()
    qc.setQueryData<ReferralListEntry[]>(queryKeys.referrals(), [])
    createReferral.optimistic!(createVars, qc)
    updateReferralParty.optimistic!({
      id: referralId,
      memberOnRunId: 'pn-run-1',
      presentAtReferralParty: true,
      referralPartyResults: null,
      followUp: false,
      doctorsUpdated: false,
    }, qc)

    expect(qc.getQueryData<ReferralDetail>(queryKeys.referral(referralId))?.memberOnRunId).toBe('pn-run-1')
    expect(qc.getQueryData<ReferralListEntry[]>(queryKeys.referrals())![0]?.memberOnRunId).toBe('pn-run-1')
  })

  it('records PN repayments (including overpayment) and reversals optimistically in the double-entry ledger', () => {
    const qc = new QueryClient()
    qc.setQueryData<PnLedgerData>(queryKeys.pnLedger(), {
      balances: [
        {
          memberId: 'pn-1',
          memberName: 'Dara',
          totalBillsUsd: 20,
          totalBillsRiels: 0,
          totalRepaidUsd: 0,
          totalRepaidRiels: 0,
          totalAdjustmentsUsd: 0,
          totalAdjustmentsRiels: 0,
          balanceUsd: 20,
          balanceRiels: 0,
          entryCount: 1,
          lastActivityAt: '2026-11-10T08:00:00Z',
        },
      ],
      entries: [
        {
          id: 'bill-1',
          memberId: 'pn-1',
          memberName: 'Dara',
          entryType: 'Bill',
          debitAccount: 'Clinic:ReferralExpense',
          creditAccount: 'PN:Payable',
          amountUsd: 20,
          amountRiels: 0,
          referralId: referralId,
          patientName: 'Sokha Chan',
          reversedEntryId: null,
          isReversed: false,
          notes: 'Referral bill recorded',
          createdAt: '2026-11-10T08:00:00Z',
          createdByUserId: null,
          createdByName: null,
        },
      ],
    })

    // Overpay $25 when $20 is owed -> balance becomes -$5
    recordPnRepayment.optimistic!({
      memberId: 'pn-1',
      memberName: 'Dara',
      amountUsd: 25,
      amountRiels: null,
      notes: 'Cash',
    }, qc)

    const afterRepay = qc.getQueryData<PnLedgerData>(queryKeys.pnLedger())!
    expect(afterRepay.balances[0]).toMatchObject({
      memberId: 'pn-1',
      totalRepaidUsd: 25,
      balanceUsd: -5,
    })
    const repayEntry = afterRepay.entries[0]!
    expect(repayEntry).toMatchObject({
      entryType: 'Repayment',
      debitAccount: 'PN:Payable',
      creditAccount: 'Clinic:Cash',
      amountUsd: -25,
    })

    // Reverse that repayment -> balance returns to +$20
    reversePnLedgerEntry.optimistic!({ id: repayEntry.id, notes: 'Typo' }, qc)
    const afterReverse = qc.getQueryData<PnLedgerData>(queryKeys.pnLedger())!
    expect(afterReverse.balances[0]).toMatchObject({
      memberId: 'pn-1',
      totalAdjustmentsUsd: 25,
      balanceUsd: 20,
    })
    expect(afterReverse.entries[0]).toMatchObject({
      entryType: 'Adjustment',
      debitAccount: 'Clinic:Cash',
      creditAccount: 'PN:Payable',
      amountUsd: 25,
      reversedEntryId: repayEntry.id,
    })
    expect(afterReverse.entries.find(e => e.id === repayEntry.id)?.isReversed).toBe(true)
  })
})

describe('referral partner optimistic edits', () => {
  const partner = (name: string, isActive: boolean, id = name): ReferralPartner => ({ id, name, remarks: null, isActive, createdAt: 'then', updatedAt: 'then' })

  it('lists active partners first, then by name', () => {
    expect(sortReferralPartners([partner('B', true), partner('A', false), partner('A2', true)]).map(p => p.name)).toEqual(['A2', 'B', 'A'])
  })

  it('an edit keeps createdAt and re-sorts; a delete removes by id', () => {
    const qc = new QueryClient()
    qc.setQueryData<ReferralPartner[]>(queryKeys.referralPartners(), [partner('A', true), partner('B', true)])
    updateReferralPartner.optimistic!({ id: 'A', name: 'A', remarks: 'x', isActive: false }, qc)
    updateReferralPartner.optimistic!({ id: 'A', name: 'A', remarks: 'x', isActive: false }, qc)
    const edited = qc.getQueryData<ReferralPartner[]>(queryKeys.referralPartners())!
    expect(edited.map(p => p.id)).toEqual(['B', 'A'])
    expect(edited[1]).toMatchObject({ createdAt: 'then', remarks: 'x', isActive: false })

    deleteReferralPartner.optimistic!({ id: 'B', name: 'B' }, qc)
    expect(qc.getQueryData<ReferralPartner[]>(queryKeys.referralPartners())!.map(p => p.id)).toEqual(['A'])
  })
})

describe('referral summary and run on a new referral', () => {
  const run = (id: string, date: string, time: string): ReferralRun =>
    ({ id, date, time, isAcceptingNewReferrals: true, referralCount: 0, createdAt: 'then', updatedAt: 'then' })

  it('a referral made offline shows its summary and the run it is scheduled on', () => {
    const qc = new QueryClient()
    qc.setQueryData<ReferralRun[]>(queryKeys.referralRuns(), [run('run-1', '2026-12-08', '13:00:00')])
    qc.setQueryData<ReferralListEntry[]>(queryKeys.referrals(), [])
    const vars = { ...createVars, referralSummary: 'Needs ECG', referralRunId: 'run-1' }
    createReferral.optimistic!(vars, qc)
    createReferral.optimistic!(vars, qc)

    const expected = { referralSummary: 'Needs ECG', referralRunId: 'run-1', runDate: '2026-12-08', runTime: '13:00:00' }
    expect(qc.getQueryData<ReferralListEntry[]>(queryKeys.referrals())).toHaveLength(1)
    expect(qc.getQueryData<ReferralListEntry[]>(queryKeys.referrals())![0]).toMatchObject(expected)
    expect(qc.getQueryData<ReferralDetail>(queryKeys.referral(referralId))).toMatchObject(expected)
    expect(qc.getQueryData<ReferralListEntry[]>(queryKeys.referralsByConsult(consultId))![0]).toMatchObject(expected)
  })

  it('without a summary or run the referral is unscheduled', () => {
    const qc = new QueryClient()
    createReferral.optimistic!(createVars, qc)
    expect(qc.getQueryData<ReferralListEntry[]>(queryKeys.referralsByConsult(consultId))![0])
      .toMatchObject({ referralSummary: null, referralRunId: null, runDate: null, runTime: null })
  })

  it('waits for a run that was added on this device', () => {
    expect(createReferral.dependsOn!({ ...createVars, referralRunId: 'run-1' })).toEqual([consultId, context.patientId, 'run-1'])
    expect(createReferral.dependsOn!(createVars)).toEqual([consultId, context.patientId])
  })
})

describe('scheduling a referral on a run', () => {
  const runs: ReferralRun[] = [
    { id: 'run-1', date: '2026-12-08', time: '09:00:00', isAcceptingNewReferrals: true, referralCount: 0, createdAt: 'then', updatedAt: 'then' },
    { id: 'run-2', date: '2026-12-09', time: '13:00:00', isAcceptingNewReferrals: true, referralCount: 0, createdAt: 'then', updatedAt: 'then' },
  ]

  function seeded() {
    const qc = new QueryClient()
    qc.setQueryData<ReferralRun[]>(queryKeys.referralRuns(), runs)
    qc.setQueryData<ReferralListEntry[]>(queryKeys.referrals(), [])
    createReferral.optimistic!(createVars, qc)
    return qc
  }

  it('schedules, moves and unschedules on the detail, the list and the consult list', () => {
    const qc = seeded()
    const read = () => [
      qc.getQueryData<ReferralDetail>(queryKeys.referral(referralId)),
      qc.getQueryData<ReferralListEntry[]>(queryKeys.referrals())![0],
      qc.getQueryData<ReferralListEntry[]>(queryKeys.referralsByConsult(consultId))![0],
    ]

    updateReferralRun.optimistic!({ id: referralId, referralRunId: 'run-1' }, qc)
    updateReferralRun.optimistic!({ id: referralId, referralRunId: 'run-1' }, qc)
    for (const r of read()) expect(r).toMatchObject({ referralRunId: 'run-1', runDate: '2026-12-08', runTime: '09:00:00' })

    updateReferralRun.optimistic!({ id: referralId, referralRunId: 'run-2' }, qc)
    for (const r of read()) expect(r).toMatchObject({ referralRunId: 'run-2', runDate: '2026-12-09', runTime: '13:00:00' })

    updateReferralRun.optimistic!({ id: referralId, referralRunId: null }, qc)
    for (const r of read()) expect(r).toMatchObject({ referralRunId: null, runDate: null, runTime: null })
  })

  it('is checked against the referral it changes, and waits for a run made offline', () => {
    expect(updateReferralRun.recordIds!({ id: referralId, referralRunId: 'run-1' })).toEqual([referralId])
    expect(updateReferralRun.baseQueries!({ id: referralId, referralRunId: null })).toEqual([queryKeys.referral(referralId)])
    expect(updateReferralRun.dependsOn!({ id: referralId, referralRunId: 'run-1' })).toEqual(['run-1'])
    expect(updateReferralRun.dependsOn!({ id: referralId, referralRunId: null })).toEqual([])
    expect(updateReferralRun.describe({ id: referralId, patientName: 'Sokha Chan', referralRunId: null })).toBe('Unschedule referral for Sokha Chan')
  })
})

describe('referral run optimistic edits', () => {
  const run = (id: string, date: string, time: string, extra: Partial<ReferralRun> = {}): ReferralRun =>
    ({ id, date, time, isAcceptingNewReferrals: true, referralCount: 0, createdAt: 'then', updatedAt: 'then', ...extra })

  it('a new run joins the list in departure order, once', () => {
    const qc = new QueryClient()
    qc.setQueryData<ReferralRun[]>(queryKeys.referralRuns(), [run('b', '2026-12-09', '09:00:00'), run('d', '2026-12-07', '13:00:00')])
    const vars = { id: 'c', date: '2026-12-08', time: '09:00:00', isAcceptingNewReferrals: true }
    createReferralRun.optimistic!(vars, qc)
    createReferralRun.optimistic!(vars, qc)
    expect(qc.getQueryData<ReferralRun[]>(queryKeys.referralRuns())!.map(r => r.id)).toEqual(['d', 'c', 'b'])
    expect(qc.getQueryData<ReferralRun[]>(queryKeys.referralRuns())![1]).toMatchObject({ referralCount: 0, isAcceptingNewReferrals: true })

    createReferralRun.revert!(vars, qc)
    expect(qc.getQueryData<ReferralRun[]>(queryKeys.referralRuns())!.map(r => r.id)).toEqual(['d', 'b'])
    expect(createReferralRun.creates).toBe(true)
  })

  it('an edit keeps the count, re-sorts, and moves the date and time shown on its referrals', () => {
    const qc = new QueryClient()
    qc.setQueryData<ReferralRun[]>(queryKeys.referralRuns(), [run('a', '2026-12-08', '09:00:00', { referralCount: 3 }), run('b', '2026-12-09', '09:00:00')])
    qc.setQueryData<ReferralListEntry[]>(queryKeys.referrals(), [])
    createReferral.optimistic!({ ...createVars, referralRunId: 'a' }, qc)
    updateReferralRunDetails.optimistic!({ id: 'a', date: '2026-12-10', time: '13:00:00', isAcceptingNewReferrals: false }, qc)

    const runs = qc.getQueryData<ReferralRun[]>(queryKeys.referralRuns())!
    expect(runs.map(r => r.id)).toEqual(['b', 'a'])
    expect(runs[1]).toMatchObject({ referralCount: 3, date: '2026-12-10', isAcceptingNewReferrals: false, createdAt: 'then' })
    expect(qc.getQueryData<ReferralListEntry[]>(queryKeys.referrals())![0]).toMatchObject({ runDate: '2026-12-10', runTime: '13:00:00' })
  })

  it('a delete removes the run by id', () => {
    const qc = new QueryClient()
    qc.setQueryData<ReferralRun[]>(queryKeys.referralRuns(), [run('a', '2026-12-08', '09:00:00'), run('b', '2026-12-09', '09:00:00')])
    deleteReferralRun.optimistic!({ id: 'a', label: 'x' }, qc)
    expect(qc.getQueryData<ReferralRun[]>(queryKeys.referralRuns())!.map(r => r.id)).toEqual(['b'])
  })
})

describe('a referral started from a saved consult', () => {
  const visitId = '01930000-0000-7000-8000-000000000020'
  const savedConsult = (referredFor: string | null) => ({
    id: consultId,
    visitId,
    date: '2026-11-09T07:45:00Z',
    pastMedicalHistory: null,
    consultation: 'exam',
    treatmentPlan: null,
    referredFor,
    referralSummary: referredFor ? 'Chest X-ray' : null,
    referralNotes: null,
    remarks: null,
    doctorId: context.doctorId,
    doctorNickname: 'Lim',
    diagnoses: [],
    isEditLocked: true,
  })

  it('marks a consult saved as not referred as referred, as the server does', () => {
    const qc = new QueryClient()
    qc.setQueryData<VisitConsult[]>(queryKeys.consults(visitId), [savedConsult(null)])
    createReferral.optimistic!({ ...createVars, visitId, referredFor: 'Chronic', referralSummary: 'Diabetes review' }, qc)

    expect(qc.getQueryData<VisitConsult[]>(queryKeys.consults(visitId))![0]).toMatchObject({ referredFor: 'Chronic', referralSummary: 'Diabetes review' })
    expect(qc.getQueryData<ReferralListEntry[]>(queryKeys.referralsByConsult(consultId))).toHaveLength(1)
  })

  it('keeps the referral a consult already names', () => {
    const qc = new QueryClient()
    qc.setQueryData<VisitConsult[]>(queryKeys.consults(visitId), [savedConsult('Diagnostic')])
    createReferral.optimistic!({ ...createVars, visitId, referredFor: 'Acute' }, qc)

    expect(qc.getQueryData<VisitConsult[]>(queryKeys.consults(visitId))![0]).toMatchObject({ referredFor: 'Diagnostic', referralSummary: 'Chest X-ray' })
  })
})
