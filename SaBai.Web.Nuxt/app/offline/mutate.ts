import { replaceEqualDeep, type Query, type QueryClient, type QueryKey } from '@tanstack/vue-query'
import type { AnyOfflineMutationDef, OfflineMutationDef } from './defineOfflineMutation'
import { isNetworkError } from './network'
import { runOptimistic } from './optimistic'
import type { Outbox } from './outbox'
import { getApiErrorStatus } from '~/utils/apiErrors'

export type OfflineMutationOutcome<TResult> =
  | { queued: false, result: TResult } // server accepted it now
  | { queued: true } // saved on this device, will be sent later

export interface OfflineMutationRuntime {
  queryClient: QueryClient
  outbox: Outbox
  /** Whether requests are currently failing to reach the server. */
  isOffline: () => boolean
  /** A request just failed for network reasons. */
  reportNetworkFailure?: () => void
  /** Called after an item was queued while the device looks online, to send it soon. */
  scheduleReplay?: () => void
  /** Converts a device time to the server's clock as an HTTP-date (see serverTime.ts). */
  serverTimeAt?: (deviceMs: number) => string | undefined
  /** Pauses between conflict checks (tests replace it). */
  wait?: (ms: number) => Promise<void>
  /** A live send got 401: the session ended (the write was queued for after sign-in). */
  onUnauthorized?: () => void
}

/** Shown when a live save hits a change someone else made since the data was loaded. */
export const LIVE_CONFLICT_MESSAGE
  = 'Not saved. Someone else changed this record while you had it open. Their version is now loaded. Check it, then save again.'

/** Sends of one live write: the first, then one after each check that found the record unchanged. */
const MAX_LIVE_SENDS = 4
/** Wait before checking again after a second refusal, so the reloaded data is clearly newer than the other change. */
const CONFLICT_RECHECK_DELAY_MS = 1500

/** What a write is based on: the cached queries that show its record, their age, and the record as shown. */
interface WriteBasis {
  keys: QueryKey[]
  /** Server time the oldest of them was fetched (`If-Unmodified-Since`); undefined → sent unchecked. */
  baseTime?: string
  /** The record as each of them shows it. */
  seen: unknown[]
}

function cachedBaseQueries(def: AnyOfflineMutationDef, vars: unknown, queryClient: QueryClient): Query[] {
  const cache = queryClient.getQueryCache()
  const cached = (def.baseQueries?.(vars, queryClient) ?? [])
    .map(queryKey => cache.find({ queryKey, exact: true }))
    .filter((query): query is Query => query?.state.data !== undefined)
  // What is on screen is what the user acted on: a copy nothing reads (kept for offline use) can be days old.
  const shown = cached.filter(query => query.getObserversCount() > 0)
  return shown.length > 0 ? shown : cached
}

/**
 * The basis of a write, from the definition's `baseQueries` only. A write
 * that names none, or whose record no cached query shows, is sent without
 * `If-Unmodified-Since`: the other lists its optimistic edit touches say
 * nothing about what the user saw.
 */
function basisOf(def: AnyOfflineMutationDef, vars: unknown, runtime: OfflineMutationRuntime): WriteBasis {
  const queries = cachedBaseQueries(def, vars, runtime.queryClient)
  const ages = queries.map(query => query.state.dataUpdatedAt).filter(age => age > 0)
  return {
    keys: queries.map(query => query.queryKey),
    baseTime: ages.length > 0 ? runtime.serverTimeAt?.(Math.min(...ages)) : undefined,
    seen: queries.map(query => recordIn(def, query.state.data, vars, query.queryKey)),
  }
}

function recordIn(def: AnyOfflineMutationDef, data: unknown, vars: unknown, queryKey: QueryKey): unknown {
  return def.basedOnRecord ? def.basedOnRecord(data, vars, queryKey) : data
}

/**
 * After a 412: reloads the queries the write was based on and reports whether
 * the record in them is still exactly what the user saw. True means the
 * refusal was a false alarm (the other change was already on screen, or did
 * not touch this record) and the write can be sent again. False when it
 * differs, or when it could not be reloaded.
 */
async function recordUnchanged(def: AnyOfflineMutationDef, vars: unknown, basis: WriteBasis, queryClient: QueryClient): Promise<boolean> {
  if (basis.keys.length === 0) return false
  const startedAt = Date.now()
  await Promise.all(basis.keys.map(queryKey => queryClient.refetchQueries({ queryKey, exact: true, type: 'all' })))
  const cache = queryClient.getQueryCache()
  return basis.keys.every((queryKey, index) => {
    const state = cache.find({ queryKey, exact: true })?.state
    if (!state || state.status !== 'success' || state.dataUpdatedAt < startedAt) return false
    const before = basis.seen[index]
    return before !== undefined && replaceEqualDeep(before, recordIn(def, state.data, vars, queryKey)) === before
  })
}

/**
 * Makes an offline-capable write:
 * 1. notes what it is based on (`baseQueries`) and runs `optimistic`;
 * 2. queues it when the device is offline, or when earlier writes are still
 *    queued (order is kept) or waiting for a record it changes or needs;
 * 3. otherwise sends it now, with `If-Unmodified-Since` set to that data's
 *    server time. Success → `onSuccess`, `{ queued: false, result }`.
 *    A network failure → queued. 401 → queued and the user is sent to sign in.
 *    412 → the optimistic edit is undone and the record reloaded. If it is
 *    still what the user saw, the write is made again from the reloaded data,
 *    without telling the user; only when it really differs (or cannot be
 *    reloaded) is an error saying so thrown. Any other error (the server
 *    answered) → the optimistic edit is undone and the error is thrown, so
 *    forms show validation messages as usual.
 */
export async function runOfflineMutation<TVars, TResult>(
  def: OfflineMutationDef<TVars, TResult>,
  vars: TVars,
  runtime: OfflineMutationRuntime,
): Promise<OfflineMutationOutcome<TResult>> {
  const { queryClient, outbox } = runtime
  const optimistic = def.optimistic

  for (let sends = 1; ; sends++) {
    const basis = basisOf(def, vars, runtime)
    const { rollback } = optimistic
      ? runOptimistic(queryClient, () => optimistic(vars, queryClient))
      : { rollback: () => {} }

    const queue = async (): Promise<OfflineMutationOutcome<TResult>> => {
      try {
        await outbox.enqueue(def, vars, { baseTime: basis.baseTime })
      }
      catch (error) {
        // Could not even save it on this device (storage full or blocked).
        rollback()
        throw error
      }
      if (!runtime.isOffline()) runtime.scheduleReplay?.()
      return { queued: true }
    }

    if (runtime.isOffline() || outbox.mustQueue({ recordIds: def.recordIds?.(vars), dependsOn: def.dependsOn?.(vars) })) {
      return queue()
    }

    let result: TResult
    try {
      const headers: Record<string, string> = basis.baseTime ? { 'If-Unmodified-Since': basis.baseTime } : {}
      result = await def.send(vars, { queryClient, headers, replay: false })
    }
    catch (error) {
      if (isNetworkError(error)) {
        runtime.reportNetworkFailure?.()
        return queue()
      }
      const status = getApiErrorStatus(error)
      if (status === 401) {
        // Signed out meanwhile: keep the write for when they sign in again.
        const outcome = await queue()
        runtime.onUnauthorized?.()
        return outcome
      }
      // Restores the cache and refetches what the edit touched.
      rollback()
      if (status === 412) {
        // Times are compared in whole seconds: a change made just before the reload can refuse the next send too.
        if (sends > 1) await (runtime.wait ?? wait)(CONFLICT_RECHECK_DELAY_MS)
        const unchanged = await recordUnchanged(def, vars, basis, queryClient)
        if (unchanged && sends < MAX_LIVE_SENDS) continue
        throw Object.assign(new Error(LIVE_CONFLICT_MESSAGE), {
          name: 'ConflictError',
          status,
          data: { detail: LIVE_CONFLICT_MESSAGE },
          cause: error,
        })
      }
      throw error
    }

    try {
      await def.onSuccess?.(result, vars, queryClient)
    }
    catch (error) {
      // The server has the change; report the cache problem without failing the save.
      console.error(`Offline mutation "${def.key}" onSuccess failed`, error)
    }
    return { queued: false, result }
  }
}

const wait = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms))
