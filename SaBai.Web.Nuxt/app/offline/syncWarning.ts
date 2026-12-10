/**
 * What to warn the user about, from the offline state of this device.
 *
 * Reading saved data offline is fine and gets a calm notice. Anything that
 * means a change the user made is **not on the server** is said loudly, and
 * at once: no connection, writes waiting on this device, writes the server
 * would not take. The exception is a planned server update the API announced:
 * the server is unreachable on purpose for a short while, so that is said calmly.
 */

export interface SyncWarningInput {
  /** Requests are failing to reach the server. */
  offline: boolean
  /** The user's writes waiting to be sent. */
  pending: number
  /** The user's writes the server refused or that conflict with someone else's change. */
  failed: number
  /** Online, yet waiting writes have not gone out for a while (the server keeps failing). */
  stalled: boolean
  /** The server announced a planned update that is still within its expected window. */
  updating?: boolean
}

export type SyncWarningKind = 'failed' | 'offline-unsent' | 'offline' | 'stalled' | 'updating'

export interface SyncWarning {
  kind: SyncWarningKind
  /** `danger`: changes are not on the server. `caution`: nothing is at risk yet. `info`: expected and temporary. */
  tone: 'danger' | 'caution' | 'info'
  title: string
  detail: string
}

/** How long writes may wait while online before the user is told they are stuck. */
export const STALLED_AFTER_MS = 8_000

export function countChanges(count: number): string {
  return `${count} change${count === 1 ? '' : 's'}`
}

const isAre = (count: number) => (count === 1 ? 'is' : 'are')

/** The most serious thing to tell the user now, or null when all is well. */
export function describeSyncWarning({ offline, pending, failed, stalled, updating = false }: SyncWarningInput): SyncWarning | null {
  if (failed > 0) {
    const waiting = pending > 0 ? ` ${pending} more ${isAre(pending)} waiting${offline ? ' for a connection' : ''}.` : ''
    return {
      kind: 'failed',
      tone: 'danger',
      title: `${countChanges(failed)} could not be synced`,
      detail: `Not on the server. Review ${failed === 1 ? 'it' : 'them'} now.${waiting}`,
    }
  }
  if (offline && updating) {
    return {
      kind: 'updating',
      tone: 'info',
      title: 'Server is updating',
      detail: pending > 0
        ? `Back within about 30 seconds. ${countChanges(pending)} saved on this device and sent when it returns.`
        : 'Back within about 30 seconds. Your work is kept on this device and sent when it returns.',
    }
  }
  if (offline && pending > 0) {
    return {
      kind: 'offline-unsent',
      tone: 'danger',
      title: `No connection: ${countChanges(pending)} not sent`,
      detail: `Saved on this device only; sent when connection returns. Don't sign out or clear browser data.`,
    }
  }
  if (offline) {
    return {
      kind: 'offline',
      tone: 'caution',
      title: 'No connection to the server',
      detail: 'Showing data saved on this device — it may be out of date. New changes stay here until connection returns.',
    }
  }
  if (stalled && pending > 0 && !updating) {
    return {
      kind: 'stalled',
      tone: 'danger',
      title: `${countChanges(pending)} not sent yet`,
      detail: `The server is not accepting ${pending === 1 ? 'it' : 'them'} right now. Kept on this device and retried.`,
    }
  }
  return null
}

export const WENT_OFFLINE_MESSAGE = 'No connection to the server.'
export const WENT_OFFLINE_DETAIL = 'New changes stay on this device until connection returns.'
export const NOT_SENT_MESSAGE = 'Not sent yet: no connection.'
export const NOT_SENT_DETAIL = 'Saved on this device only. Sent when connection returns.'

/** What the connection toasts are about: not offline, offline during an announced update, or really offline. */
export type ConnectionPhase = 'online' | 'updating' | 'offline'

export function connectionPhase(offline: boolean, updating: boolean): ConnectionPhase {
  if (!offline) return 'online'
  return updating ? 'updating' : 'offline'
}

export const UPDATED_MESSAGE = 'Server is back.'
export const NOT_SENT_UPDATING_MESSAGE = 'Not sent yet: server is updating.'
export const NOT_SENT_UPDATING_DETAIL = 'Saved on this device. Sent when the server is back.'
