/**
 * Quiet, opt-in easter eggs. Nothing here changes clinical data or form
 * behaviour — only decorative loading chrome, sidebar whispers and a login tip.
 */

export const KONAMI_SEQUENCE = [
  'ArrowUp',
  'ArrowUp',
  'ArrowDown',
  'ArrowDown',
  'ArrowLeft',
  'ArrowRight',
  'ArrowLeft',
  'ArrowRight',
  'b',
  'a',
] as const

const NYAN_SESSION_KEY = 'sabai.easter.nyan'

/** Soft thank-yous for staff who dig into the version label. */
export const VERSION_WHISPERS = [
  'សបាយ — take it easy between patients.',
  'Thank you for showing up for the clinic.',
  'Built with care for every village visit.',
  'Drink water. Then the next patient.',
] as const

export const LATE_NIGHT_NOTE = 'Long day? Drink water before the next shift.'

export const CONSOLE_GREETING
  = "Sa'Bai — សបាយ. Take care of yourself between patients."

/** Normalise letter keys so "B" and "b" match the same step. */
function normaliseKey(key: string): string {
  return key.length === 1 ? key.toLowerCase() : key
}

/**
 * Returns a matcher that becomes true each time `sequence` is completed.
 * A wrong key resets; typing the first key again can restart the sequence.
 */
export function createSequenceMatcher(sequence: readonly string[]) {
  const expected = sequence.map(normaliseKey)
  let index = 0
  return (key: string): boolean => {
    const next = normaliseKey(key)
    if (next === expected[index]) {
      index += 1
      if (index >= expected.length) {
        index = 0
        return true
      }
      return false
    }
    index = next === expected[0] ? 1 : 0
    return false
  }
}

/**
 * Counts clicks inside a time window. Returns true when `needed` clicks land
 * within `windowMs` of the first click in the burst.
 */
export function createClickBurst(needed: number, windowMs: number, now: () => number = Date.now) {
  let count = 0
  let startedAt = 0
  return (): boolean => {
    const t = now()
    if (count === 0 || t - startedAt > windowMs) {
      count = 1
      startedAt = t
      return needed <= 1
    }
    count += 1
    if (count >= needed) {
      count = 0
      startedAt = 0
      return true
    }
    return false
  }
}

export function isNyanForced(
  storage: Pick<Storage, 'getItem'> | null | undefined = defaultSessionStorage(),
): boolean {
  try {
    return storage?.getItem(NYAN_SESSION_KEY) === '1'
  }
  catch {
    return false
  }
}

export function setNyanForced(
  on: boolean,
  storage: Pick<Storage, 'setItem' | 'removeItem'> | null | undefined = defaultSessionStorage(),
): void {
  try {
    if (!storage) return
    if (on) storage.setItem(NYAN_SESSION_KEY, '1')
    else storage.removeItem(NYAN_SESSION_KEY)
  }
  catch {
    // Private mode / blocked storage — whimsy simply stays off.
  }
}

export function toggleNyanForced(
  storage: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> | null | undefined = defaultSessionStorage(),
): boolean {
  const next = !isNyanForced(storage)
  setNyanForced(next, storage)
  return next
}

/** True from 22:00 through 04:59 in the viewer's local clock. */
export function isLateClinicHour(date: Date = new Date()): boolean {
  const hour = date.getHours()
  return hour >= 22 || hour < 5
}

/** Stable pick for a given day so the whisper does not flicker on re-render. */
export function versionWhisperFor(date: Date = new Date()): string {
  const day = Math.floor(date.getTime() / 86_400_000)
  return VERSION_WHISPERS[((day % VERSION_WHISPERS.length) + VERSION_WHISPERS.length) % VERSION_WHISPERS.length]!
}

function defaultSessionStorage(): Storage | null {
  try {
    return typeof sessionStorage === 'undefined' ? null : sessionStorage
  }
  catch {
    return null
  }
}
