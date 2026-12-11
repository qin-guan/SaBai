/**
 * Toasts sit outside dialog content. Open modals (Reka `DismissableLayer`) set
 * `pointer-events: none` on `body`, and native `<dialog showModal()>` puts the
 * dialog in the browser top layer above any z-index. Helpers here keep toasts
 * dismissible while a modal is open.
 */

/** True when the event target is inside a Sonner or classic toast container. */
export function isToastEventTarget(target: EventTarget | null | undefined): boolean {
  if (!(target instanceof Element))
    return false
  return !!target.closest('[data-sonner-toaster], [data-sonner-toast], [data-rht-toaster]')
}

/**
 * Prevent a dialog/sheet from treating a toast interaction as an outside
 * dismiss (which would close the guided vision test, etc.).
 */
export function keepDialogOpenForToast(event: { defaultPrevented: boolean, preventDefault: () => void, detail?: { originalEvent?: Event } }): void {
  const original = event.detail?.originalEvent
  const target = (original?.target ?? (event as unknown as Event).target) as EventTarget | null
  if (isToastEventTarget(target))
    event.preventDefault()
}

const TOP_LAYER_ATTR = 'data-sabai-toast-top-layer'
let topLayerOwners = 0

/**
 * Lift page toasters into the browser top layer so they stay above a native
 * `<dialog showModal()>`. Pair every call with the returned release function.
 * Safe with nested modals (ref-counted).
 */
export function elevateToastsAboveModal(): () => void {
  if (typeof document === 'undefined')
    return () => {}

  topLayerOwners += 1
  if (topLayerOwners === 1) {
    document.querySelectorAll<HTMLElement>('[data-sonner-toaster], [data-rht-toaster]').forEach((el) => {
      if (!el.hasAttribute('popover'))
        el.setAttribute('popover', 'manual')
      el.setAttribute(TOP_LAYER_ATTR, '')
      try {
        el.showPopover()
      }
      catch {
        // Older browsers without Popover API: toast may stay under the dialog.
      }
    })
  }

  let released = false
  return () => {
    if (released)
      return
    released = true
    topLayerOwners = Math.max(0, topLayerOwners - 1)
    if (topLayerOwners > 0)
      return
    document.querySelectorAll<HTMLElement>(`[${TOP_LAYER_ATTR}]`).forEach((el) => {
      try {
        el.hidePopover()
      }
      catch {
        // ignore
      }
      el.removeAttribute(TOP_LAYER_ATTR)
      el.removeAttribute('popover')
    })
  }
}
