/**
 * Toasts sit outside dialog content. Open modals (Reka `DismissableLayer`) set
 * `pointer-events: none` on `body`, and native `<dialog showModal()>` puts the
 * dialog in the browser top layer above any z-index. Helpers here keep toasts
 * dismissible while a modal is open.
 */
import { computed, shallowRef } from 'vue'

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

/**
 * Native `<dialog showModal()>` makes everything outside the dialog inert, and
 * that includes other top-layer elements: a toaster lifted with the Popover API
 * shows above the dialog but still ignores taps. The only place a toast stays
 * interactive is inside the dialog, so open modals offer a host element here and
 * toasters teleport into the topmost one (`toastHost`).
 */
const toastHosts = shallowRef<HTMLElement[]>([])

/** The element toasters should render into right now, or null for their normal place. */
export const toastHost = computed<HTMLElement | null>(() => toastHosts.value.at(-1) ?? null)

/**
 * Offer `host` (an element inside an open modal `<dialog>`) as the place for
 * toasts while that dialog is open. Pair every call with the returned release
 * function. Nested modals stack: the most recently opened one wins.
 */
export function hostToastsInModal(host: HTMLElement): () => void {
  toastHosts.value = [...toastHosts.value, host]
  let released = false
  return () => {
    if (released)
      return
    released = true
    toastHosts.value = toastHosts.value.filter(el => el !== host)
  }
}
