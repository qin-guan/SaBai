import type { DehydrateOptions, Query, QueryClient } from '@tanstack/vue-query'
import {
  persistQueryClientRestore,
  persistQueryClientSubscribe,
  type PersistedClient,
  type Persister,
} from '@tanstack/query-persist-client-core'
import { createStore, del, get, set } from 'idb-keyval'

/**
 * Keeps the Vue Query cache in IndexedDB, so whatever this device has fetched
 * stays readable offline and after a reload.
 *
 * - Restored before the app renders (the API plugin awaits `restore()`).
 * - Kept for {@link QUERY_CACHE_MAX_AGE_MS}, and dropped when
 *   {@link QUERY_CACHE_VERSION} changes. It survives an ordinary app update,
 *   so the first open after updating is not an empty app refetching everything.
 * - Only queries with data are saved, never in an error state: a query whose
 *   refetch failed offline is saved as its last good data. Queries with
 *   `meta: { persist: false }` (face search, the session check…) are skipped.
 * - It holds patient data: `clear()` runs on sign-out (in every open tab). A
 *   save still waiting for its throttle is dropped then, so it cannot write
 *   the old data back.
 */

export const QUERY_CACHE_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000
const DB_NAME = 'sabai-query-cache'
const STORE_NAME = 'cache'
const KEY = 'vue-query'
/**
 * Bump when a release changes the shape of cached API data in a way older
 * cached entries would break the screens (a field the code now reads without
 * a fallback, a changed query key meaning). Every device then drops its saved
 * cache once and downloads afresh. Additive changes do not need a bump.
 */
export const QUERY_CACHE_VERSION = '1'
const THROTTLE_MS = 1000
/**
 * The interval between saves while the cache is busy filling (the offline
 * download changes it many times a second for minutes): each save serializes
 * the whole cache on the main thread.
 */
const BUSY_THROTTLE_MS = 15_000
/** Longest a due save waits for the main thread to be idle. */
const IDLE_TIMEOUT_MS = 2000

/**
 * Runs `fn` when the main thread is idle (at most IDLE_TIMEOUT_MS later).
 * Serializing the cache (megabytes with a few thousand patients) blocks the
 * page, so it should not land in the middle of rendering a list or a click.
 */
function whenIdle(fn: () => void) {
  if (typeof requestIdleCallback === 'function')
    requestIdleCallback(fn, { timeout: IDLE_TIMEOUT_MS })
  else
    setTimeout(fn, 0)
}

export function shouldPersistQuery(query: Pick<Query, 'state' | 'meta'>): boolean {
  return query.state.data !== undefined && query.meta?.persist !== false
}

/** Saves an errored query as its last good data, so it is restored as data, not as an error. */
export function sanitizePersistedClient(client: PersistedClient): PersistedClient {
  return {
    ...client,
    clientState: {
      ...client.clientState,
      mutations: [],
      queries: client.clientState.queries.map((query) => {
        const state = query.state
        return {
          ...query,
          state: {
            ...state,
            status: 'success',
            error: null,
            fetchStatus: 'idle',
            fetchFailureCount: 0,
            fetchFailureReason: null,
          },
        }
      }),
    },
  }
}

export interface QueryPersistence {
  restore: () => Promise<void>
  /** Starts saving cache changes. */
  start: () => void
  /**
   * While busy, saves are spaced {@link BUSY_THROTTLE_MS} apart instead of
   * {@link THROTTLE_MS}; when it ends, what is waiting is saved at once.
   */
  setBusy: (busy: boolean) => void
  /** Stops saving, forgets the saved cache, and resumes saving the (now empty) cache. */
  clear: () => Promise<void>
}

export function createQueryPersistence(
  queryClient: QueryClient,
  { buster = QUERY_CACHE_VERSION }: { buster?: string } = {},
): QueryPersistence {
  const store = typeof indexedDB === 'undefined' ? undefined : createStore(DB_NAME, STORE_NAME)
  // Saves the latest state at most once per THROTTLE_MS (BUSY_THROTTLE_MS
  // while busy; when the main thread is next idle, from the end of the
  // interval), and when the page is left or hidden.
  // Removing the saved cache also drops a save that is still waiting.
  let pending: PersistedClient | undefined
  let timer: ReturnType<typeof setTimeout> | undefined
  let scheduled = false
  let lastSavedAt = 0
  let busy = false
  function flush() {
    clearTimeout(timer)
    timer = undefined
    scheduled = false
    const client = pending
    pending = undefined
    if (!client || !store) return
    lastSavedAt = Date.now()
    set(KEY, JSON.stringify(sanitizePersistedClient(client)), store).catch((error) => {
      console.warn('Could not save the offline cache', error)
    })
  }
  if (typeof window !== 'undefined') window.addEventListener('pagehide', flush)
  // A phone may kill a hidden app without `pagehide`.
  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') flush()
    })
  }
  function schedule() {
    scheduled = true
    const wait = Math.max(0, lastSavedAt + (busy ? BUSY_THROTTLE_MS : THROTTLE_MS) - Date.now())
    timer = setTimeout(() => {
      timer = undefined
      whenIdle(flush)
    }, wait)
  }
  const persister: Persister = {
    persistClient(client) {
      pending = client
      if (!scheduled) schedule()
    },
    async restoreClient() {
      const raw = store ? await get<string>(KEY, store) : undefined
      return raw ? (JSON.parse(raw) as PersistedClient) : undefined
    },
    async removeClient() {
      clearTimeout(timer)
      timer = undefined
      scheduled = false
      // A save already waiting for idle time finds nothing to write.
      pending = undefined
      if (store) await del(KEY, store)
    },
  }

  const dehydrateOptions: DehydrateOptions = {
    shouldDehydrateQuery: shouldPersistQuery,
    shouldDehydrateMutation: () => false,
  }
  const props = { queryClient, persister, buster, maxAge: QUERY_CACHE_MAX_AGE_MS, dehydrateOptions }
  let unsubscribe: (() => void) | undefined

  return {
    async restore() {
      try {
        await persistQueryClientRestore(props)
      }
      catch (error) {
        // A corrupt or unreadable cache is discarded; the app fetches afresh.
        console.warn('Could not restore the offline cache', error)
      }
    },
    start() {
      unsubscribe ??= persistQueryClientSubscribe(props)
    },
    setBusy(next) {
      if (busy === next) return
      busy = next
      // Done: do not leave the result waiting out the long interval. (A save
      // already handed to `whenIdle` has no timer and runs by itself.)
      if (!busy && timer !== undefined) {
        clearTimeout(timer)
        schedule()
      }
    },
    async clear() {
      unsubscribe?.()
      unsubscribe = undefined
      queryClient.clear()
      await persister.removeClient()
      unsubscribe = persistQueryClientSubscribe(props)
    },
  }
}
