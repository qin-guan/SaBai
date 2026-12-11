/**
 * Starting a referral from a consult that is already saved (the "Add referral"
 * action under Consults for this visit). The writes are stubbed at the offline
 * layer (`mutateOffline`), and the run list is served from a stub.
 */
import { describe, expect, it, vi } from 'vitest'
import { mountWithApp, settle, waitFor } from './support'

interface Call { key: string, vars: Record<string, unknown> }
const calls: Call[] = []

vi.mock('~/offline/runtime', async (importOriginal) => {
  const actual = await importOriginal<Record<string, unknown>>()
  return {
    ...actual,
    mutateOffline: vi.fn(async (def: { key: string }, vars: Call['vars']) => {
      calls.push({ key: def.key, vars })
      return { queued: false, result: { id: vars.id } }
    }),
  }
})

const today = new Date().toISOString().slice(0, 10)
vi.mock('~/offline/mutations/referrals', async (importOriginal) => {
  const actual = await importOriginal<Record<string, unknown>>()
  return {
    ...actual,
    fetchReferralRuns: async () => [
      { id: 'run-open', date: '2999-01-01', time: '09:00:00', isAcceptingNewReferrals: true, referralCount: 0 },
      { id: 'run-closed', date: today, time: '13:00:00', isAcceptingNewReferrals: false, referralCount: 0 },
    ],
  }
})

const { default: ConsultReferralDialog } = await import('~/components/consults/ConsultReferralDialog.vue')

const consult = {
  id: 'consult-1',
  visitId: 'visit-1',
  date: '2026-11-09T07:45:00Z',
  pastMedicalHistory: null,
  consultation: 'exam',
  treatmentPlan: null,
  referredFor: null,
  referralSummary: null,
  referralNotes: null,
  remarks: null,
  doctorId: 'doctor-1',
  doctorNickname: 'Lim',
  diagnoses: [],
  isEditLocked: true,
}

function addButton() {
  return [...document.querySelectorAll('button')].find(b => b.textContent?.trim() === 'Add referral') as HTMLButtonElement
}

function referralCreates() {
  return calls.filter(c => c.key === 'referrals.create')
}

describe('adding a referral to a saved consult', () => {
  it('asks for the referral type, then opens the referral against that consult', async () => {
    calls.length = 0
    const onClose = vi.fn()
    mountWithApp(ConsultReferralDialog, { consult, onClose })
    const type = await waitFor(() => document.querySelector<HTMLSelectElement>('[data-referral-type]'), 'the referral type')
    expect([...type.options].map(o => o.value)).not.toContain('Not Referred')

    addButton().click()
    await settle()
    expect(referralCreates()).toHaveLength(0)
    expect(document.body.textContent).toContain('Choose what the patient is referred for')

    type.value = 'Chronic'
    type.dispatchEvent(new Event('change'))
    const summary = document.querySelector<HTMLInputElement>('input[placeholder^="e.g. Suspected"]')!
    summary.value = '  Diabetes review '
    summary.dispatchEvent(new Event('input'))
    await settle()

    addButton().click()
    await settle()
    expect(referralCreates()).toHaveLength(1)
    expect(referralCreates()[0]!.vars).toMatchObject({
      consultId: 'consult-1',
      visitId: 'visit-1',
      referredFor: 'Chronic',
      referralSummary: 'Diabetes review',
      referralRunId: null,
    })
    expect(onClose).toHaveBeenCalled()
  })

  it('offers only runs still taking referrals', async () => {
    calls.length = 0
    mountWithApp(ConsultReferralDialog, { consult })
    await waitFor(() => document.querySelector('option[value="run-open"]'), 'the open run')
    expect(document.querySelector('option[value="run-closed"]')).toBeNull()
  })
})
