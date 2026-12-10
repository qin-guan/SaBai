import type { QueryClient } from '@tanstack/vue-query'
import { readLocal, writeLocal } from './storage'

/**
 * Downloading the working set for offline use.
 *
 * Each domain registers, at module top level next to its offline mutations,
 * what it needs on a device without a connection:
 *
 * ```ts
 * registerOfflinePrefetch('village-codes', qc => qc.fetchQuery(villageCodesQueryOptions(false)).then(() => {}))
 * ```
 *
 * Use `fetchQuery` (not `prefetchQuery`, which swallows errors) with the same
 * query options the screens use, so the data lands under the same keys. Give
 * `roles` (as in the endpoint's `Roles(...)`) when not every staff role may
 * read what it downloads; it is skipped for users without one of them. The
 * runner runs them with bounded concurrency after sign-in while online (at
 * most once per {@link PREFETCH_MIN_INTERVAL_MS}) and from "Download for
 * offline use" on the sync page.
 *
 * The requests a run makes through the query client it is given are marked
 * with the run's id (see {@link offlineDownloadRunId}), so the API records the
 * whole download as one audit entry instead of one per patient read. Fetch
 * through that client (`fetchQuery`, `ensureQueryData`) and pass the query's
 * `signal` on, or the reads are audited one by one.
 */

export type OfflinePrefetchFn = (queryClient: QueryClient) => Promise<void>

export interface OfflinePrefetchOptions {
  /** Staff roles that may read what it downloads; omitted: every signed-in user. */
  roles?: readonly string[]
}

export interface RunPrefetchOptions {
  concurrency?: number
  /** The signed-in user's roles: prefetches limited to other roles are skipped. */
  roles?: readonly string[]
}

export interface PrefetchState {
  running: boolean
  total: number
  done: number
  /** Names of the prefetches that failed in the current or last run. */
  failed: string[]
  /** Device time (ms) the last run finished. */
  lastRunAt?: number
}

/** Header naming the offline download run a request belongs to (PhiAccessAuditMiddleware.OfflineDownloadHeader). */
export const OFFLINE_DOWNLOAD_HEADER = 'X-SaBai-Offline-Download'

/** The abort signals of requests made by an offline download run, by run id. */
const downloadSignals = new WeakMap<AbortSignal, string>()

/** The id of the offline download run that made the request with this signal, if one did. */
export function offlineDownloadRunId(signal: AbortSignal | null | undefined): string | undefined {
  return signal ? downloadSignals.get(signal) : undefined
}

const FETCH_METHODS = new Set<PropertyKey>(['fetchQuery', 'ensureQueryData', 'prefetchQuery', 'fetchInfiniteQuery', 'ensureInfiniteQueryData', 'prefetchInfiniteQuery'])

/**
 * The query client handed to prefetches: the same client, but the queries it
 * fetches mark their signal as belonging to run `runId`. Screens fetching
 * meanwhile use the real client and are not marked.
 */
function downloadClient(queryClient: QueryClient, runId: string): QueryClient {
  function mark(options: unknown): unknown {
    const queryFn = (options as { queryFn?: unknown } | undefined)?.queryFn
    if (typeof queryFn !== 'function') return options
    return {
      ...(options as object),
      queryFn: (context: { signal?: AbortSignal }) => {
        if (context.signal) downloadSignals.set(context.signal, runId)
        return queryFn(context)
      },
    }
  }
  return new Proxy(queryClient, {
    get(target, property) {
      const value: unknown = Reflect.get(target, property, target)
      if (typeof value !== 'function') return value
      // Bound to the real client: its private fields are not reachable through the proxy.
      if (FETCH_METHODS.has(property)) return (options: unknown, ...rest: unknown[]) => value.call(target, mark(options), ...rest)
      return value.bind(target)
    },
  })
}

/** The roles the API lets read clinical records and clinic lists (villages, medication, visits). */
export const CLINIC_STAFF_ROLES: readonly string[] = ['admin', 'member']

export const PREFETCH_MIN_INTERVAL_MS = 30 * 60 * 1000
export const PREFETCH_CONCURRENCY = 3
const LAST_RUN_KEY = 'sabai.offline.prefetchedAt'

const prefetches = new Map<string, { fn: OfflinePrefetchFn, roles?: readonly string[] }>()
const listeners = new Set<(state: PrefetchState) => void>()
let state: PrefetchState = { running: false, total: 0, done: 0, failed: [], lastRunAt: readLocal<number>(LAST_RUN_KEY) }
let current: Promise<PrefetchState> | undefined
/** Device time (ms) of the last automatic attempt, complete or not (not persisted). */
let lastAttemptAt: number | undefined

function setState(next: PrefetchState) {
  state = next
  for (const listener of listeners) listener(state)
}

/** Registers (or, under the same name, replaces) a prefetch. Call at module top level. */
export function registerOfflinePrefetch(name: string, fn: OfflinePrefetchFn, options: OfflinePrefetchOptions = {}): void {
  prefetches.set(name, { fn, roles: options.roles })
}

export function getPrefetchState(): PrefetchState {
  return state
}

export function subscribePrefetch(listener: (state: PrefetchState) => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/**
 * Runs every registered prefetch the user's `roles` allow, at most
 * `concurrency` at a time. Concurrent calls share one run.
 */
export function runOfflinePrefetch(
  queryClient: QueryClient,
  { concurrency = PREFETCH_CONCURRENCY, roles }: RunPrefetchOptions = {},
): Promise<PrefetchState> {
  current ??= (async () => {
    const queue = [...prefetches.entries()]
      .filter(([, entry]) => !entry.roles || entry.roles.some(role => roles?.includes(role)))
      .map(([name, entry]) => [name, entry.fn] as const)
    const failed: string[] = []
    const client = downloadClient(queryClient, crypto.randomUUID())
    let done = 0
    setState({ ...state, running: true, total: queue.length, done: 0, failed: [] })

    async function worker() {
      for (let next = queue.shift(); next; next = queue.shift()) {
        const [name, fn] = next
        try {
          await fn(client)
        }
        catch (error) {
          console.warn(`Offline download "${name}" failed`, error)
          failed.push(name)
        }
        done++
        setState({ ...state, done, failed: [...failed] })
      }
    }

    await Promise.all(Array.from({ length: Math.max(1, Math.min(concurrency, queue.length)) }, worker))
    const lastRunAt = Date.now()
    if (failed.length === 0) writeLocal(LAST_RUN_KEY, lastRunAt)
    setState({ ...state, running: false, lastRunAt: failed.length === 0 ? lastRunAt : state.lastRunAt })
    return state
  })().finally(() => {
    current = undefined
  })
  return current
}

/**
 * Runs the prefetch unless a complete run finished, or an automatic attempt
 * started, less than `minIntervalMs` ago.
 */
export function maybeRunOfflinePrefetch(
  queryClient: QueryClient,
  { minIntervalMs = PREFETCH_MIN_INTERVAL_MS, now = Date.now(), roles }: { minIntervalMs?: number, now?: number, roles?: readonly string[] } = {},
): Promise<PrefetchState> | undefined {
  if (current) return current
  const recent = (time: number | undefined) => time !== undefined && now - time < minIntervalMs
  if (recent(state.lastRunAt) || recent(lastAttemptAt)) return undefined
  lastAttemptAt = now
  return runOfflinePrefetch(queryClient, { roles })
}

/** Forgets when the last download ran (sign-out, another user signed in), so the next user downloads their own. */
export function resetPrefetchState(): void {
  lastAttemptAt = undefined
  writeLocal(LAST_RUN_KEY, undefined)
  setState({ running: false, total: 0, done: 0, failed: [] })
}
