/**
 * A new build can arrive at any time, and the person may never be idle, so the
 * banner (`PwaUpdateBanner`) offers it by hand as soon as it is waiting.
 * Installing reloads the page, so it only happens by itself after a quiet
 * spell: no input and nothing unsaved for `UPDATE_IDLE_MS`, then a visible
 * countdown of `UPDATE_COUNTDOWN_MS` that any input or unsaved work cancels.
 */

/** No input and nothing unsaved for this long starts the countdown. */
export const UPDATE_IDLE_MS = 30_000
/** How long the banner counts down before the update installs by itself. */
export const UPDATE_COUNTDOWN_MS = 30_000
/** How often a waiting update is reconsidered (the countdown's tick). */
export const UPDATE_CHECK_MS = 1_000

export interface UpdateSituation {
  /** Unsaved work on screen (`hasPendingWork`). */
  pending: boolean
  /** How long there has been neither input nor unsaved work. */
  quietMs: number
}

export type UpdateDecision
  /** Only the manual Update button. */
  = | { action: 'offer' }
  /** Quiet for long enough: the update installs by itself in `secondsLeft`. */
    | { action: 'countdown', secondsLeft: number }
  /** The countdown ran out undisturbed: install now (reloads). */
    | { action: 'apply' }

export function decideUpdate({ pending, quietMs }: UpdateSituation): UpdateDecision {
  if (pending || quietMs < UPDATE_IDLE_MS)
    return { action: 'offer' }
  const leftMs = UPDATE_IDLE_MS + UPDATE_COUNTDOWN_MS - quietMs
  if (leftMs <= 0)
    return { action: 'apply' }
  return { action: 'countdown', secondsLeft: Math.ceil(leftMs / 1000) }
}
