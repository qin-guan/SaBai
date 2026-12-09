/**
 * What to warn the user about, from the offline state of this device.
 *
 * Reading saved data offline is fine and gets a calm notice. Anything that
 * means a change the user made is **not on the server** is said loudly, and
 * at once: no connection, writes waiting on this device, writes the server
 * would not take.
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
}

export type SyncWarningKind = 'failed' | 'offline-unsent' | 'offline' | 'stalled'

export interface SyncWarning {
  kind: SyncWarningKind
  /** `danger`: changes are not on the server. `caution`: nothing is at risk yet. */
  tone: 'danger' | 'caution'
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
export function describeSyncWarning({ offline, pending, failed, stalled }: SyncWarningInput): SyncWarning | null {
  if (failed > 0) {
    const waiting = pending > 0 ? ` ${pending} more ${isAre(pending)} waiting${offline ? ' for a connection' : ''}.` : ''
    return {
      kind: 'failed',
      tone: 'danger',
      title: `${countChanges(failed)} could not be synced`,
      detail: `${failed === 1 ? 'It is' : 'They are'} not on the server. Review ${failed === 1 ? 'it' : 'them'} now.${waiting}`,
    }
  }
  if (offline && pending > 0) {
    return {
      kind: 'offline-unsent',
      tone: 'danger',
      title: `No connection: ${countChanges(pending)} not sent`,
      detail: `${pending === 1 ? 'It is' : 'They are'} saved on this device only and will be sent when the connection is back. Don't sign out or clear this browser's data.`,
    }
  }
  if (offline) {
    return {
      kind: 'offline',
      tone: 'caution',
      title: 'No connection to the server',
      detail: 'You are seeing data saved on this device, which may be out of date. Changes you make now are kept on this device and sent when the connection is back.',
    }
  }
  if (stalled && pending > 0) {
    return {
      kind: 'stalled',
      tone: 'danger',
      title: `${countChanges(pending)} not sent yet`,
      detail: `The server is not accepting ${pending === 1 ? 'it' : 'them'} right now. ${pending === 1 ? 'It stays' : 'They stay'} on this device and will be tried again.`,
    }
  }
  return null
}

export const WENT_OFFLINE_MESSAGE = 'No connection to the server.'
export const WENT_OFFLINE_DETAIL = 'Changes you make now are saved on this device only, and sent when the connection is back.'
export const NOT_SENT_MESSAGE = 'Not sent yet: no connection.'
export const NOT_SENT_DETAIL = 'Your change is saved on this device only. It will be sent when the connection is back.'
