import { toast } from 'vue-sonner'
import type { OfflineMutationOutcome } from '~/offline/mutate'
import { isNetworkError } from '~/offline/network'
import { isServerUpdating } from '~/offline/runtime'
import { NOT_SENT_DETAIL, NOT_SENT_MESSAGE, NOT_SENT_UPDATING_DETAIL, NOT_SENT_UPDATING_MESSAGE } from '~/offline/syncWarning'
import { getApiErrorMessage } from '~/utils/apiErrors'
import type { FeedbackAction } from '~/utils/feedback'
import { requestFeedback } from '~/utils/feedbackRequests'

/**
 * The public offline API, auto-imported from here (app/offline itself is not
 * an auto-import directory).
 */
export { defineOfflineMutation, requestOptions } from '~/offline/defineOfflineMutation'
export type { OfflineMutationContext, OfflineMutationDef } from '~/offline/defineOfflineMutation'
export { isNetworkError }
export { registerOfflinePrefetch } from '~/offline/prefetch'

/** How long the "not sent yet" warning stays up: longer than a success toast, it must be read. */
const NOT_SENT_TOAST_MS = 12_000

/**
 * Warns that a write did not reach the server: it is saved on this device
 * only (the outbox) until the connection is back. A warning, never a success.
 * During an announced server update it says so instead of "no connection".
 */
export function notifyQueued(): void {
  if (isServerUpdating()) {
    toast.warning(NOT_SENT_UPDATING_MESSAGE, { description: NOT_SENT_UPDATING_DETAIL, duration: NOT_SENT_TOAST_MS })
    return
  }
  toast.warning(NOT_SENT_MESSAGE, { description: NOT_SENT_DETAIL, duration: NOT_SENT_TOAST_MS })
}

/**
 * The one way forms report an offline mutation's outcome, so every screen
 * says the same thing: the success message when the server accepted it, or
 * the "not sent yet" warning when it was queued.
 *
 * ```ts
 * const outcome = await mutateAsync(vars)
 * notifySaved(outcome, 'Vitals saved.')
 * // A main action can also ask, at most once a day, how easy it was:
 * notifySaved(outcome, 'Vitals saved.', 'vitals.save')
 * ```
 */
export function notifySaved(outcome: OfflineMutationOutcome<unknown>, successMessage: string, feedback?: FeedbackAction): void {
  if (outcome.queued) {
    notifyQueued()
    return
  }
  toast.success(successMessage)
  // Only after a save that went through: a rating is not asked for while the device is offline.
  if (feedback)
    requestFeedback(feedback)
}

/**
 * Message for a failed read: "needs a connection" when the device is offline,
 * otherwise the API's message. For online-only features and error states.
 */
export function describeLoadError(error: unknown, fallback = "Couldn't load this."): string {
  return isNetworkError(error)
    ? "This needs a connection. Try again when you're back online."
    : getApiErrorMessage(error, fallback)
}
