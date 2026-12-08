import { QueryClient } from '@tanstack/vue-query'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createQueryPersistence, QUERY_CACHE_VERSION } from '~/offline/queryPersistence'
import { getStartupTimings, resetStartupTimings, timeStartup } from '~/offline/startupTiming'

// The persisted cache lives in IndexedDB (absent under node): keep it in a map.
const saved = vi.hoisted(() => new Map<string, string>())
vi.mock('idb-keyval', () => ({
  createStore: () => ({}),
  get: async (key: string) => saved.get(key),
  set: async (key: string, value: string) => void saved.set(key, value),
  del: async (key: string) => void saved.delete(key),
}))

describe('query persistence', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.stubGlobal('indexedDB', {})
    saved.clear()
  })
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  const savedQueries = () => {
    const raw = saved.get('vue-query')
    return raw ? (JSON.parse(raw).clientState.queries as Array<{ queryKey: unknown[] }>).map(q => q.queryKey[0]) : undefined
  }

  it('saves a change about a second later, but while busy only every 15 seconds, and at once when no longer busy', async () => {
    const queryClient = new QueryClient()
    const persistence = createQueryPersistence(queryClient)
    persistence.start()

    queryClient.setQueryData(['a'], 1)
    await vi.advanceTimersByTimeAsync(1100)
    expect(savedQueries()).toEqual(['a'])

    persistence.setBusy(true)
    queryClient.setQueryData(['b'], 2)
    await vi.advanceTimersByTimeAsync(5000)
    expect(savedQueries()).toEqual(['a'])
    await vi.advanceTimersByTimeAsync(10_000)
    expect(savedQueries()).toEqual(['a', 'b'])

    queryClient.setQueryData(['c'], 3)
    await vi.advanceTimersByTimeAsync(2000)
    expect(savedQueries()).toEqual(['a', 'b'])
    persistence.setBusy(false)
    await vi.advanceTimersByTimeAsync(100)
    expect(savedQueries()).toEqual(['a', 'b', 'c'])
  })

  it('restores a cache saved by another build, and drops one saved under another cache version', async () => {
    const first = new QueryClient()
    const persistence = createQueryPersistence(first)
    persistence.start()
    first.setQueryData(['patients'], ['p1'])
    await vi.advanceTimersByTimeAsync(1100)
    expect(JSON.parse(saved.get('vue-query')!).buster).toBe(QUERY_CACHE_VERSION)

    const sameVersion = new QueryClient()
    await createQueryPersistence(sameVersion).restore()
    expect(sameVersion.getQueryData(['patients'])).toEqual(['p1'])

    const nextVersion = new QueryClient()
    await createQueryPersistence(nextVersion, { buster: 'next' }).restore()
    expect(nextVersion.getQueryData(['patients'])).toBeUndefined()
    expect(saved.has('vue-query')).toBe(false)
  })
})

describe('start-up timings', () => {
  afterEach(() => resetStartupTimings())

  it('records each step, including one that failed', async () => {
    expect(await timeStartup('ok', async () => 42)).toBe(42)
    await expect(timeStartup('bad', async () => {
      throw new Error('no')
    })).rejects.toThrow('no')
    expect(getStartupTimings().map(({ label, failed }) => ({ label, failed }))).toEqual([
      { label: 'ok', failed: false },
      { label: 'bad', failed: true },
    ])
  })
})
