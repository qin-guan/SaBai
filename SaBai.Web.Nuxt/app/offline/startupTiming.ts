/**
 * How long each start-up step took on this device, so a slow open can be
 * traced to its cause (reading the saved cache, the outbox, the session
 * check) on the device where it is slow.
 *
 * Each step is also a `performance.measure` named `sabai:<step>`, so it shows
 * in the browser's performance tools, and the Sync page lists them.
 */

export interface StartupTiming {
  /** What was timed, in words the Sync page can show. */
  label: string
  /** Milliseconds, rounded. */
  ms: number
  /** Whether the step failed (it is still timed). */
  failed: boolean
}

const timings: StartupTiming[] = []
const listeners = new Set<(timings: readonly StartupTiming[]) => void>()

function now(): number {
  return typeof performance !== 'undefined' ? performance.now() : Date.now()
}

function record(label: string, startedAt: number, failed: boolean) {
  const ms = Math.round(now() - startedAt)
  timings.push({ label, ms, failed })
  try {
    performance.measure(`sabai:${label}`, { start: startedAt, duration: ms })
  }
  catch {
    // No User Timing API (old browser, tests): the list above is enough.
  }
  for (const listener of listeners) listener(timings)
}

/** Runs `fn` and records how long it took, whether it resolved or threw. */
export async function timeStartup<T>(label: string, fn: () => Promise<T>): Promise<T> {
  const startedAt = now()
  try {
    const result = await fn()
    record(label, startedAt, false)
    return result
  }
  catch (error) {
    record(label, startedAt, true)
    throw error
  }
}

/** Records a step that ended now and began at `startedAt` (a `performance.now()` time; 0 is page start). */
export function recordStartup(label: string, startedAt = 0): void {
  record(label, startedAt, false)
}

export function getStartupTimings(): readonly StartupTiming[] {
  return timings
}

export function subscribeStartupTimings(listener: (timings: readonly StartupTiming[]) => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/** For tests. */
export function resetStartupTimings(): void {
  timings.length = 0
}
