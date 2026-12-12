/**
 * Regression: a station form on an abandoned visit must not take input.
 *
 * The server refuses every new record on an abandoned visit, so a form that let
 * staff fill it in failed on save and the typed values were lost. Station pages
 * wrap their form in <VisitFormLock :locked="abandoned">: its fields and buttons
 * are disabled, and Ctrl/⌘+S (useSaveShortcut) no longer submits it.
 */
import { describe, expect, it, vi } from 'vitest'
import { defineComponent, h, ref } from 'vue'
import { mountWithApp, settle } from './support'

const { default: VisitFormLock } = await import('~/components/patient/VisitFormLock.vue')

function mountLockedForm(locked: boolean) {
  const save = vi.fn()
  const Form = defineComponent({
    setup() {
      useSaveShortcut(save)
      return () => h('form', [h('input', { 'aria-label': 'Weight' }), h('button', { type: 'submit' }, 'Save')])
    },
  })
  const isLocked = ref(locked)
  const Page = defineComponent({
    setup: () => () => h(VisitFormLock, { locked: isLocked.value }, () => h(Form)),
  })
  mountWithApp(Page, {})
  return { save, isLocked }
}

describe('a station form on an abandoned visit', () => {
  it('disables its fields and buttons and ignores the save shortcut', async () => {
    const { save } = mountLockedForm(true)
    await settle()

    expect(document.querySelector('input[aria-label="Weight"]')!.matches(':disabled')).toBe(true)
    expect(document.querySelector('button[type=submit]')!.matches(':disabled')).toBe(true)
    expect(runSaveShortcut()).toBe(false)
    expect(save).not.toHaveBeenCalled()
  })

  it('leaves an open visit\'s form usable', async () => {
    const { save, isLocked } = mountLockedForm(false)
    await settle()

    expect(document.querySelector('input[aria-label="Weight"]')!.matches(':disabled')).toBe(false)
    expect(runSaveShortcut()).toBe(true)
    expect(save).toHaveBeenCalledOnce()

    // The visit is abandoned (e.g. on another device) while the form is open.
    isLocked.value = true
    await settle()
    expect(document.querySelector('input[aria-label="Weight"]')!.matches(':disabled')).toBe(true)
    expect(runSaveShortcut()).toBe(false)
  })
})
