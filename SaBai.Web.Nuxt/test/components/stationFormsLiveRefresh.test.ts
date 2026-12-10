/**
 * Regression: station forms must survive a live refresh.
 *
 * Post-mortem (vision guided test, Dec 2026): on a visit with no vision record
 * yet, the lookup failed with 404, so its query had no data. Every refetch put
 * such a query back to loading (`isLoading` true for a moment), and the form,
 * shown only while not loading, was swapped out and mounted again: the guided
 * test restarted at step 1 or closed with nothing filled in. The live stream
 * refetches the screen whenever anyone in the clinic saves vision, after a
 * reconnect and on a return to the app, so this hit mid-test.
 *
 * These tests mount the real forms with the real queries and fetchers, the API
 * answering "no record" (404), and reload them exactly as the live stream does.
 */
import { describe, expect, it, vi } from 'vitest'
import { queryKeys } from '~/utils/api'
import { clickButton, dialogText, liveCatchUp, liveRefresh, mountWithApp, notFound, settle, waitFor } from './support'

vi.mock('@sabai/sdk/clients', async (importOriginal) => {
  const actual = await importOriginal<Record<string, unknown>>()
  return {
    ...actual,
    // No record saved yet for any visit: the API's 404.
    saBaiAPIEndpointsEyesightGetByVisitGetEndpoint: vi.fn(() => notFound()),
    saBaiAPIEndpointsVitalsGetByVisitGetEndpoint: vi.fn(() => notFound()),
    saBaiAPIEndpointsDentalGetByVisitGetEndpoint: vi.fn(() => notFound()),
    saBaiAPIEndpointsDentalAttachmentsListGetEndpoint: vi.fn(() => notFound()),
  }
})

const { default: EyesightForm } = await import('~/components/vision/EyesightForm.vue')
const { default: VitalsForm } = await import('~/components/vitals/VitalsForm.vue')
const { default: DentalForm } = await import('~/components/dental/DentalForm.vue')

/** Picks a chart line in the open guided test. */
async function pickLine(denominator: number) {
  const line = await waitFor(() => document.querySelector<HTMLButtonElement>(`button[aria-label="Line 6/${denominator}"]`), `line 6/${denominator}`)
  line.click()
  await settle()
}

function inputValue(label: string) {
  const labelEl = [...document.querySelectorAll('label')].find(l => l.textContent?.trim() === label)
  const input = labelEl && document.getElementById(labelEl.htmlFor)
  expect(input, label).toBeInstanceOf(HTMLInputElement)
  return input as HTMLInputElement
}

async function type(input: HTMLInputElement, value: string) {
  input.value = value
  input.dispatchEvent(new Event('input'))
  await settle()
}

describe('vision form on a visit with no vision record', () => {
  it('keeps the guided test where it was through a live refresh, and fills the form', async () => {
    const { queryClient } = mountWithApp(EyesightForm, { visitId: 'visit-1' })
    await settle()

    await clickButton(/^\s*Guided test\s*$/)
    await clickButton(/Start with the right eye/)
    await pickLine(18)
    await clickButton(/Record 6\/18/)
    // 6/18 is worse than 6/12: the guide asks for a pinhole reading.
    expect(dialogText()).toContain('Right eye · pinhole')

    // Someone else saves a vision record: the live stream reloads the eyesight queries.
    await liveRefresh(queryClient, queryKeys.eyesight('').slice(0, 1))
    await settle()
    expect(dialogText(), 'the guided test must not restart').toContain('Right eye · pinhole')

    await pickLine(12)
    await clickButton(/Record 6\/12/)
    await pickLine(9)
    await clickButton(/Record 6\/9/)

    // A reconnect: everything on screen is reloaded.
    await liveCatchUp(queryClient)
    await settle()
    expect(dialogText()).toContain('Check the readings')

    await clickButton(/Fill in the form/)
    expect(dialogText()).toBeNull()
    expect(inputValue('Right eye visual acuity').value).toBe('6/18')
    expect(inputValue('Right eye pinhole').value).toBe('6/12')
    expect(inputValue('Left eye visual acuity').value).toBe('6/9')

    // And a refresh after filling it in leaves the readings alone.
    await liveCatchUp(queryClient)
    await settle()
    expect(inputValue('Right eye visual acuity').value).toBe('6/18')
  })

  it('treats the missing record as an empty form, not a failed load', async () => {
    const { queryClient } = mountWithApp(EyesightForm, { visitId: 'visit-2' })
    await settle()
    const state = queryClient.getQueryState(queryKeys.eyesight('visit-2'))
    expect(state?.status).toBe('success')
    expect(state?.data).toBeNull()
  })
})

const VITALS_PROPS = { visitDate: '2026-12-10', patient: { dateOfBirth: '1990-01-01', gender: 'Male' } }

describe.each([
  ['vitals', VitalsForm, queryKeys.vitals('').slice(0, 1), VITALS_PROPS],
  ['dental', DentalForm, queryKeys.dental('').slice(0, 1), {}],
] as const)('%s form on a visit with no record', (_name, Form, root, props) => {
  it('stays mounted through live refreshes', async () => {
    const { queryClient } = mountWithApp(Form, { visitId: 'visit-3', ...props })
    const form = await waitFor(() => document.querySelector('form'), 'the form')

    await liveRefresh(queryClient, root)
    await settle()
    await liveCatchUp(queryClient)
    await settle()

    // The same element: not swapped for the loading message and mounted again.
    expect(document.querySelector('form')).toBe(form)
    expect(document.body.textContent).not.toMatch(/Loading (vitals|dental consult)/)
  })
})

describe('vitals form', () => {
  it('keeps what was typed through a live refresh', async () => {
    const { queryClient } = mountWithApp(VitalsForm, { visitId: 'visit-4', ...VITALS_PROPS })
    const input = await waitFor(() => document.querySelector<HTMLInputElement>('form input:not([type=hidden])'), 'a vitals input')
    await type(input, '37')

    await liveCatchUp(queryClient)
    await settle()

    expect(document.querySelector('form input:not([type=hidden])')).toBe(input)
    expect(input.value).toBe('37')
  })
})
