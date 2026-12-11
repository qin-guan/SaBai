/**
 * Regression: one consult form must not save as two consults.
 *
 * Post-mortem (Dec 2026): visits were found with the same consult twice. The
 * form counted as saving only while the consult request ran. After that it
 * still had to add the referral and place each order, one request at a time,
 * and only then cleared the form. All that time Save was enabled again, the
 * form still held the consult as unsaved input, and every save chose a new id.
 * So pressing Save (or Ctrl+S, or the leave dialog's Save) in that window sent
 * the consult again as a new one, with its own referral and orders.
 *
 * The writes are stubbed at the offline layer (`mutateOffline`): the consult is
 * accepted at once and the referral is held, as on slow clinic Wi-Fi.
 */
import { describe, expect, it, vi } from 'vitest'
import { mountWithApp, settle, waitFor } from './support'

interface Call { key: string, vars: { id?: string } }
const calls: Call[] = []
let consultAnswer: (vars: { id: string }) => Promise<unknown> = async vars => ({ id: vars.id })
let releaseReferral: () => void = () => {}

vi.mock('~/offline/runtime', async (importOriginal) => {
  const actual = await importOriginal<Record<string, unknown>>()
  return {
    ...actual,
    mutateOffline: vi.fn(async (def: { key: string }, vars: Call['vars']) => {
      calls.push({ key: def.key, vars })
      if (def.key === 'consults.create')
        return { queued: false, result: await consultAnswer(vars as { id: string }) }
      if (def.key === 'referrals.create')
        await new Promise<void>((resolve) => { releaseReferral = resolve })
      return { queued: false, result: { id: vars.id } }
    }),
  }
})

// Nuxt's `useState` is not available outside Nuxt; which consults this device saved does not matter here.
vi.mock('~/composables/useDoneConsults', () => ({ useDoneConsults: () => ({ remember: () => {} }) }))

const { default: ConsultForm } = await import('~/components/consults/ConsultForm.vue')

const consultCreates = () => calls.filter(c => c.key === 'consults.create')

function form() {
  return document.querySelector<HTMLFormElement>('form[aria-label="Doctor\'s consult form"]')!
}

function saveButton() {
  return [...form().querySelectorAll('button[type=submit]')][0] as HTMLButtonElement
}

async function fillConsult({ referred }: { referred: boolean }) {
  await waitFor(() => document.querySelector('[data-diagnosis-category]'), 'the consult form')
  const category = document.querySelector<HTMLSelectElement>('[data-diagnosis-category]')!
  category.value = [...category.options].find(o => o.value)!.value
  category.dispatchEvent(new Event('change'))
  const details = document.querySelector<HTMLTextAreaElement>('[data-diagnosis-details]')!
  details.value = 'Upper respiratory tract infection'
  details.dispatchEvent(new Event('input'))
  if (referred) {
    const referredFor = [...form().querySelectorAll('select')].find(s => [...s.options].some(o => o.value === 'Not Referred'))!
    referredFor.value = [...referredFor.options].find(o => o.value && o.value !== 'Not Referred' && o.value !== 'AdvancedVision')!.value
    referredFor.dispatchEvent(new Event('change'))
  }
  await settle()
}

describe('consult form saving', () => {
  it('sends the consult once when saved again while its referral is still being added', async () => {
    calls.length = 0
    consultAnswer = async vars => ({ id: vars.id })
    mountWithApp(ConsultForm, { visitId: 'visit-dup-1' })
    await settle()
    await fillConsult({ referred: true })

    saveButton().click()
    await waitFor(() => calls.some(c => c.key === 'referrals.create'), 'the referral to be sent')

    // The consult is saved; the referral has not answered yet.
    expect(consultCreates()).toHaveLength(1)
    expect(saveButton().disabled).toBe(true)
    // The form no longer holds the saved consult.
    expect(document.querySelector<HTMLTextAreaElement>('[data-diagnosis-details]')!.value).toBe('')

    // Ctrl+S and the leave dialog call the same submit as the form.
    form().dispatchEvent(new Event('submit', { cancelable: true }))
    await settle()
    expect(consultCreates()).toHaveLength(1)

    releaseReferral()
    await settle()
    expect(saveButton().disabled).toBe(false)
    expect(consultCreates()).toHaveLength(1)
  })

  it('saves again with the same id after the server refused, and a new consult gets a new id', async () => {
    calls.length = 0
    let refuse = true
    consultAnswer = async (vars) => {
      if (refuse)
        throw Object.assign(new Error('Server error'), { status: 500 })
      return { id: vars.id }
    }
    mountWithApp(ConsultForm, { visitId: 'visit-dup-2' })
    await settle()
    await fillConsult({ referred: false })

    saveButton().click()
    await settle()
    expect(consultCreates()).toHaveLength(1)
    // Refused: what was typed stays.
    expect(document.querySelector<HTMLTextAreaElement>('[data-diagnosis-details]')!.value).not.toBe('')

    refuse = false
    saveButton().click()
    await settle()
    const [first, second] = consultCreates()
    expect(second!.vars.id).toBe(first!.vars.id)

    await fillConsult({ referred: false })
    saveButton().click()
    await settle()
    expect(consultCreates()).toHaveLength(3)
    expect(consultCreates()[2]!.vars.id).not.toBe(first!.vars.id)
  })
})
