/**
 * useFirstLoad: a loading state for the first load only, never for a refetch.
 * Regression for the vision guided test post-mortem (see test/components/stationFormsLiveRefresh.test.ts).
 */
import { QueryClient, QueryObserver } from '@tanstack/vue-query'
import { describe, expect, it, vi } from 'vitest'
import { nextTick, ref } from 'vue'
import { useFirstLoad } from '~/composables/useFirstLoad'

describe('useFirstLoad', () => {
  it('shows the first load, then never again for the same record', async () => {
    const isLoading = ref(true)
    const show = useFirstLoad(isLoading)
    expect(show.value).toBe(true)

    isLoading.value = false
    expect(show.value).toBe(false)

    // A refetch of a query with no data: isLoading flips back on.
    isLoading.value = true
    await nextTick()
    expect(show.value).toBe(false)
    isLoading.value = false
    expect(show.value).toBe(false)
  })

  it('shows nothing when the data was already there (cached)', () => {
    const isLoading = ref(false)
    const show = useFirstLoad(isLoading)
    expect(show.value).toBe(false)
    isLoading.value = true
    expect(show.value).toBe(false)
  })

  it('shows the first load of each record when the key changes', async () => {
    const isLoading = ref(true)
    const visitId = ref('visit-1')
    const show = useFirstLoad(isLoading, visitId)
    isLoading.value = false
    expect(show.value).toBe(false)

    // The component switches to another visit; the query notices a moment later.
    visitId.value = 'visit-2'
    await nextTick()
    isLoading.value = true
    expect(show.value).toBe(true)
    isLoading.value = false
    expect(show.value).toBe(false)

    // A refetch of visit-2 is a refetch, not a first load.
    isLoading.value = true
    expect(show.value).toBe(false)
  })

  it('shows the first load once a disabled lookup gets its id', () => {
    // useConsult(requestedConsultId): disabled (not loading) until there is an id.
    const consultId = ref<string | null>(null)
    const isLoading = ref(false)
    const show = useFirstLoad(isLoading, consultId)
    expect(show.value).toBe(false)
    consultId.value = 'c1'
    isLoading.value = true
    expect(show.value).toBe(true)
    isLoading.value = false
    expect(show.value).toBe(false)
  })

  it('stays settled when a lookup that fails is refetched the way the live stream does', async () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false, networkMode: 'offlineFirst' } } })
    const failure = Object.assign(new Error('Service Unavailable'), { status: 503 })
    const observer = new QueryObserver(client, { queryKey: ['eyesight', 'v1'], queryFn: () => Promise.reject(failure) })
    const isLoading = ref(true)
    const shown: boolean[] = []
    const show = useFirstLoad(isLoading)
    const unsubscribe = observer.subscribe((result) => {
      isLoading.value = result.isLoading
      shown.push(show.value)
    })
    await vi.waitFor(() => expect(observer.getCurrentResult().status).toBe('error'))
    shown.length = 0

    await client.invalidateQueries({ refetchType: 'active' })
    await vi.waitFor(() => expect(observer.getCurrentResult().fetchStatus).toBe('idle'))

    // The query itself did go back to loading (it has no data)…
    expect(observer.getCurrentResult().data).toBeUndefined()
    // …but what the screen shows never did.
    expect(shown.length).toBeGreaterThan(0)
    expect(shown).not.toContain(true)
    unsubscribe()
    client.clear()
  })
})
