/** @vitest-environment jsdom */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { elevateToastsAboveModal, isToastEventTarget, keepDialogOpenForToast } from '~/utils/toastLayer'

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

describe('elevateToastsAboveModal', () => {
  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('opens and closes the toaster as a manual popover, ref-counted across modals', () => {
    const toaster = document.createElement('div')
    toaster.setAttribute('data-sonner-toaster', '')
    const showPopover = vi.fn()
    const hidePopover = vi.fn()
    Object.assign(toaster, { showPopover, hidePopover })
    document.body.appendChild(toaster)

    const releaseFirst = elevateToastsAboveModal()
    expect(toaster.getAttribute('popover')).toBe('manual')
    expect(toaster.hasAttribute('data-sabai-toast-top-layer')).toBe(true)
    expect(showPopover).toHaveBeenCalledOnce()

    const releaseSecond = elevateToastsAboveModal()
    expect(showPopover).toHaveBeenCalledOnce()

    releaseFirst()
    expect(hidePopover).not.toHaveBeenCalled()
    releaseSecond()
    expect(hidePopover).toHaveBeenCalledOnce()
    expect(toaster.hasAttribute('popover')).toBe(false)
    expect(toaster.hasAttribute('data-sabai-toast-top-layer')).toBe(false)
  })
})
