/**
 * When a new build of the app is waiting, it is installed by itself at a
 * moment nobody will notice: nothing unsaved on screen, and the person either
 * idle or with the app in the background. Installing reloads the page, so
 * while there is unsaved work the update waits and the banner offers a manual
 * "Update" instead (`PwaUpdateBanner`).
 */

/** No pointer, key or touch input for this long counts as idle. */
export const UPDATE_IDLE_MS = 30_000
/** How often a waiting update is reconsidered. */
export const UPDATE_CHECK_MS = 5_000
/** A waiting update that found no quiet moment for this long is offered manually as well. */
export const UPDATE_PROMPT_AFTER_MS = 3 * 60_000

export interface UpdateSituation {
  /** Unsaved work on screen (`hasPendingWork`). */
  pending: boolean
  /** No input for `UPDATE_IDLE_MS`. */
  idle: boolean
  /** The tab or installed app is in the background. */
  hidden: boolean
  /** How long the update has been waiting. */
  waitedMs: number
}

/**
 * - `apply`: install now (reloads).
 * - `prompt`: cannot install by itself; show the manual Update button.
 * - `wait`: the person is active but has nothing unsaved; a quiet moment should come soon.
 */
export function decideUpdate({ pending, idle, hidden, waitedMs }: UpdateSituation): 'apply' | 'prompt' | 'wait' {
  if (pending)
    return 'prompt'
  if (idle || hidden)
    return 'apply'
  return waitedMs >= UPDATE_PROMPT_AFTER_MS ? 'prompt' : 'wait'
}
