/** @vitest-environment jsdom */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { hostToastsInModal, isToastEventTarget, keepDialogOpenForToast, toastHost } from '~/utils/toastLayer'

describe('isToastEventTarget', () => {
  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('recognises Sonner and classic toast containers', () => {
    document.body.innerHTML = `
      <div data-sonner-toaster><div data-sonner-toast><button id="close">×</button></div></div>
      <div data-rht-toaster><div class="rht-active"><button id="rht">×</button></div></div>
      <button id="other">elsewhere</button>
    `
    expect(isToastEventTarget(document.getElementById('close'))).toBe(true)
    expect(isToastEventTarget(document.getElementById('rht'))).toBe(true)
    expect(isToastEventTarget(document.getElementById('other'))).toBe(false)
    expect(isToastEventTarget(null)).toBe(false)
  })
})

describe('keepDialogOpenForToast', () => {
  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('prevents default only when the outside target is a toast', () => {
    document.body.innerHTML = `
      <div data-sonner-toaster><button id="toast-btn">×</button></div>
      <button id="page-btn">page</button>
    `
    const toastEvent = {
      defaultPrevented: false,
      preventDefault: vi.fn(function (this: { defaultPrevented: boolean }) {
        this.defaultPrevented = true
      }),
      detail: { originalEvent: { target: document.getElementById('toast-btn') } },
    }
    keepDialogOpenForToast(toastEvent)
    expect(toastEvent.preventDefault).toHaveBeenCalledOnce()

    const pageEvent = {
      defaultPrevented: false,
      preventDefault: vi.fn(),
      detail: { originalEvent: { target: document.getElementById('page-btn') } },
    }
    keepDialogOpenForToast(pageEvent)
    expect(pageEvent.preventDefault).not.toHaveBeenCalled()
  })
})

describe('hostToastsInModal', () => {
  it('offers the most recently opened modal as the toast host, and falls back as they close', () => {
    const first = document.createElement('div')
    const second = document.createElement('div')
    expect(toastHost.value).toBeNull()

    const releaseFirst = hostToastsInModal(first)
    expect(toastHost.value).toBe(first)
    const releaseSecond = hostToastsInModal(second)
    expect(toastHost.value).toBe(second)

    // Closing the one underneath leaves the top one in charge.
    releaseFirst()
    releaseFirst()
    expect(toastHost.value).toBe(second)
    releaseSecond()
    expect(toastHost.value).toBeNull()
  })
})
