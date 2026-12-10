/**
 * "No record yet" must be data (`null`), not a query error.
 *
 * Regression for the vision guided test post-mortem: a lookup for a record that
 * was never saved failed with 404, its query had no data, and TanStack Query
 * puts a query without data back to `pending` on every refetch. The live stream
 * refetches the screen often, so `isLoading` kept turning true and the form
 * gated on it was unmounted mid-use.
 */
import { QueryClient, QueryObserver } from '@tanstack/vue-query'
import { describe, expect, it, vi } from 'vitest'
import { isNoRecordError, orNoRecord, withNoRecordAsNull } from '~/utils/apiErrors'

const apiError = (status: number) => Object.assign(new Error(`HTTP ${status}`), { status })

describe('orNoRecord', () => {
  it('passes a found record through', async () => {
    await expect(orNoRecord(Promise.resolve({ id: 'e1' }))).resolves.toEqual({ id: 'e1' })
  })

  it.each([404, 400])('turns the API\'s "no record" answer (%i) into null', async (status) => {
    expect(isNoRecordError(apiError(status))).toBe(true)
    await expect(orNoRecord(Promise.reject(apiError(status)))).resolves.toBeNull()
  })

  it.each([401, 403, 500, 503])('still throws a real failure (%i)', async (status) => {
    await expect(orNoRecord(Promise.reject(apiError(status)))).rejects.toThrow(`HTTP ${status}`)
  })

  it('still throws a network error (no status)', async () => {
    await expect(orNoRecord(Promise.reject(new TypeError('Failed to fetch')))).rejects.toThrow('Failed to fetch')
  })
})

describe('withNoRecordAsNull', () => {
  it('keeps the SDK query key and maps a 404 to null', async () => {
    const queryKey = [{ url: '/visits/:visitId/eyesight', params: { visitId: 'v1' } }] as const
    const options = withNoRecordAsNull({ queryKey, queryFn: async () => { throw apiError(404) } })
    expect(options.queryKey).toBe(queryKey)
    await expect(options.queryFn({} as never)).resolves.toBeNull()
  })

  it('hands the query context to the SDK request', async () => {
    const queryFn = vi.fn(async (_context: { signal: AbortSignal }) => ({ id: 'e1' }))
    const options = withNoRecordAsNull({ queryKey: ['k'], queryFn })
    const signal = new AbortController().signal
    await expect(options.queryFn({ signal } as never)).resolves.toEqual({ id: 'e1' })
    expect(queryFn).toHaveBeenCalledWith(expect.objectContaining({ signal }))
  })

  it('refuses options without a request (e.g. skipToken)', () => {
    expect(() => withNoRecordAsNull({ queryKey: ['k'], queryFn: Symbol('skip') })).toThrow(TypeError)
  })
})

/** The `isLoading` values an observer reports while `run` happens, from its first settled result on. */
async function loadingStatesDuring(queryFn: () => Promise<unknown>, run: (client: QueryClient) => Promise<unknown>) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, networkMode: 'offlineFirst' } } })
  const observer = new QueryObserver(client, { queryKey: ['eyesight', 'visit-1'], queryFn })
  const states: boolean[] = []
  const unsubscribe = observer.subscribe(result => states.push(result.isLoading))
  await vi.waitFor(() => expect(observer.getCurrentResult().isLoading).toBe(false))
  states.length = 0
  await run(client)
  await vi.waitFor(() => expect(observer.getCurrentResult().fetchStatus).toBe('idle'))
  unsubscribe()
  client.clear()
  return { states, result: observer.getCurrentResult() }
}

/** What the live stream does on a change notice and on a catch-up (useLiveStream). */
const liveRefresh = (client: QueryClient) => client.invalidateQueries({ queryKey: ['eyesight'], refetchType: 'active' })
const liveCatchUp = (client: QueryClient) => client.invalidateQueries({ refetchType: 'active' })

describe('a record lookup through live refreshes', () => {
  it('(the trap) a lookup that errors goes back to loading on every refetch', async () => {
    // Pins the TanStack behaviour the incident came from: if this ever stops
    // holding, the reasoning in useFirstLoad and orNoRecord should be revisited.
    const { states } = await loadingStatesDuring(
      () => Promise.reject(apiError(404)),
      async (client) => { await liveRefresh(client); await liveCatchUp(client) },
    )
    expect(states).toContain(true)
  })

  it('a "no record" lookup through orNoRecord stays settled, with null data', async () => {
    const { states, result } = await loadingStatesDuring(
      () => orNoRecord(Promise.reject(apiError(404))),
      async (client) => { await liveRefresh(client); await liveCatchUp(client) },
    )
    expect(states).not.toContain(true)
    expect(result.status).toBe('success')
    expect(result.data).toBeNull()
  })
})
