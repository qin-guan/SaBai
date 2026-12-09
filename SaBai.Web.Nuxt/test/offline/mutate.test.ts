import { QueryObserver, type QueryClient } from '@tanstack/vue-query'
import { describe, expect, it, vi } from 'vitest'
import type { OfflineMutationDef } from '~/offline/defineOfflineMutation'
import { LIVE_CONFLICT_MESSAGE, runOfflineMutation, type OfflineMutationRuntime } from '~/offline/mutate'
import { applyOptimistic, keepQueuedEditsVisible } from '~/offline/optimistic'
import { httpError, makeOutbox, networkError } from './helpers'

interface Item { id: string, name: string }
interface Vars { id: string, name: string }

const listKey = ['items', 'list'] as const
const detailKey = (id: string) => ['items', 'detail', id] as const

function upsertDef(send: (vars: Vars) => Promise<Item>): OfflineMutationDef<Vars, Item> {
  return {
    key: 'items.upsert',
    describe: vars => `Save ${vars.name}`,
    recordIds: vars => [vars.id],
    send: vars => send(vars),
    optimistic: (vars, qc) => {
      qc.setQueryData<Item[]>(listKey, old => old && [vars, ...old.filter(i => i.id !== vars.id)])
      qc.setQueryData<Item>(detailKey(vars.id), vars)
    },
    onSuccess: vi.fn(),
  }
}

function setup(def: OfflineMutationDef<Vars, Item>, { offline = false } = {}) {
  const { outbox, queryClient } = makeOutbox([def])
  const scheduleReplay = vi.fn()
  const runtime: OfflineMutationRuntime = { queryClient, outbox, isOffline: () => offline, scheduleReplay }
  queryClient.setQueryData<Item[]>(listKey, [{ id: 'old', name: 'Existing' }])
  return { outbox, queryClient, runtime, scheduleReplay }
}

describe('runOfflineMutation', () => {
  it('sends live when online with an empty outbox, without If-Unmodified-Since', async () => {
    const send = vi.fn(async (vars: Vars) => ({ ...vars, name: `${vars.name} (saved)` }))
    const def = upsertDef(send)
    const spy = vi.spyOn(def, 'send')
    const { runtime, outbox, queryClient } = setup(def)

    const outcome = await runOfflineMutation(def, { id: 'n1', name: 'New' }, runtime)
    expect(outcome).toEqual({ queued: false, result: { id: 'n1', name: 'New (saved)' } })
    expect(spy.mock.calls[0]?.[1].headers).toEqual({})
    expect(def.onSuccess).toHaveBeenCalledWith({ id: 'n1', name: 'New (saved)' }, { id: 'n1', name: 'New' }, queryClient)
    expect(outbox.getItems()).toEqual([])
    expect(queryClient.getQueryData(listKey)).toEqual([{ id: 'n1', name: 'New' }, { id: 'old', name: 'Existing' }])
  })

  it('queues when offline, keeping the optimistic edit, and does not call send', async () => {
    const send = vi.fn(async (vars: Vars) => vars)
    const def = upsertDef(send)
    const { runtime, outbox, queryClient, scheduleReplay } = setup(def, { offline: true })

    const outcome = await runOfflineMutation(def, { id: 'n1', name: 'New' }, runtime)
    expect(outcome).toEqual({ queued: true })
    expect(send).not.toHaveBeenCalled()
    expect(outbox.getItems()).toHaveLength(1)
    expect(scheduleReplay).not.toHaveBeenCalled()
    expect(queryClient.getQueryData(detailKey('n1'))).toEqual({ id: 'n1', name: 'New' })
  })

  it('queues behind earlier queued writes even when online, and asks for a replay', async () => {
    const send = vi.fn(async (vars: Vars) => vars)
    const def = upsertDef(send)
    const { runtime, outbox, scheduleReplay } = setup(def)
    await outbox.enqueue(def, { id: 'first', name: 'First' })

    const outcome = await runOfflineMutation(def, { id: 'n1', name: 'New' }, runtime)
    expect(outcome).toEqual({ queued: true })
    expect(send).not.toHaveBeenCalled()
    expect(outbox.getItems().map(i => (i.vars as Vars).id)).toEqual(['first', 'n1'])
    expect(scheduleReplay).toHaveBeenCalled()
  })

  it('queues a live send that fails for network reasons', async () => {
    const def = upsertDef(async () => { throw networkError() })
    const reportNetworkFailure = vi.fn()
    const { runtime, outbox, queryClient } = setup(def)
    runtime.reportNetworkFailure = reportNetworkFailure

    const outcome = await runOfflineMutation(def, { id: 'n1', name: 'New' }, runtime)
    expect(outcome).toEqual({ queued: true })
    expect(reportNetworkFailure).toHaveBeenCalled()
    expect(outbox.getItems()).toHaveLength(1)
    expect(queryClient.getQueryData(detailKey('n1'))).toEqual({ id: 'n1', name: 'New' })
  })

  it.each([400, 403, 409, 500])('rolls back the optimistic edit and throws on HTTP %i', async (status) => {
    const error = httpError(status, 'No.')
    const def = upsertDef(async () => { throw error })
    const { runtime, outbox, queryClient } = setup(def)
    const listBefore = queryClient.getQueryData(listKey)

    await expect(runOfflineMutation(def, { id: 'n1', name: 'New' }, runtime)).rejects.toBe(error)
    expect(queryClient.getQueryData(listKey)).toBe(listBefore)
    // The detail query did not exist before the edit: it is removed again.
    expect(queryClient.getQueryCache().find({ queryKey: detailKey('n1') })).toBeUndefined()
    expect(outbox.getItems()).toEqual([])
    expect(def.onSuccess).not.toHaveBeenCalled()
  })

  describe('on 412', () => {
    const based = (send: (vars: Vars) => Promise<Item>) => ({ ...upsertDef(send), baseQueries: (vars: Vars) => [detailKey(vars.id)] })
    const refusedTimes = (times: number) => {
      let calls = 0
      return vi.fn(async (vars: Vars) => {
        if (++calls <= times) throw httpError(412, 'Changed.')
        return vars
      })
    }
    /** The detail query as loaded, with the server answering `server` when it is reloaded. */
    function showing(queryClient: QueryClient, server: () => Item) {
      queryClient.setQueryDefaults(detailKey('old'), { queryFn: async () => server() })
      queryClient.setQueryData<Item>(detailKey('old'), { id: 'old', name: 'Existing' })
    }

    it('shows the conflict when the reloaded record differs from what the user saw', async () => {
      const send = refusedTimes(9)
      const def = based(send)
      const { runtime, outbox, queryClient } = setup(def)
      showing(queryClient, () => ({ id: 'old', name: 'Theirs' }))

      const error = await runOfflineMutation(def, { id: 'old', name: 'Mine' }, runtime).catch((e: unknown) => e)
      expect(error).toMatchObject({ status: 412, message: LIVE_CONFLICT_MESSAGE, data: { detail: LIVE_CONFLICT_MESSAGE } })
      expect(queryClient.getQueryData(detailKey('old'))).toEqual({ id: 'old', name: 'Theirs' })
      expect(send).toHaveBeenCalledTimes(1)
      expect(outbox.getItems()).toEqual([])
    })

    it('saves again without an error when the reloaded record is what the user saw', async () => {
      const send = refusedTimes(1)
      const def = based(send)
      const { runtime, queryClient } = setup(def)
      showing(queryClient, () => ({ id: 'old', name: 'Existing' }))

      const outcome = await runOfflineMutation(def, { id: 'old', name: 'Mine' }, runtime)
      expect(outcome).toEqual({ queued: false, result: { id: 'old', name: 'Mine' } })
      expect(send).toHaveBeenCalledTimes(2)
      expect(queryClient.getQueryData(detailKey('old'))).toEqual({ id: 'old', name: 'Mine' })
    })

    it('compares only the record the write is based on, not the rest of a list', async () => {
      const send = refusedTimes(1)
      const def = {
        ...upsertDef(send),
        baseQueries: () => [listKey],
        basedOnRecord: (data: unknown, vars: Vars) => (data as Item[]).find(i => i.id === vars.id),
      }
      const { runtime, queryClient } = setup(def)
      // Another row arrived meanwhile; the row being saved is unchanged.
      queryClient.removeQueries({ queryKey: listKey })
      queryClient.setQueryDefaults(listKey, { queryFn: async () => [{ id: 'new', name: 'Added' }, { id: 'old', name: 'Existing' }] })
      queryClient.setQueryData<Item[]>(listKey, [{ id: 'old', name: 'Existing' }])

      const outcome = await runOfflineMutation(def, { id: 'old', name: 'Mine' }, runtime)
      expect(outcome.queued).toBe(false)
      expect(send).toHaveBeenCalledTimes(2)
    })

    it('shows the conflict when the record cannot be reloaded', async () => {
      const send = refusedTimes(9)
      const def = based(send)
      const { runtime, queryClient } = setup(def)
      queryClient.setQueryData<Item>(detailKey('old'), { id: 'old', name: 'Existing' })

      const error = await runOfflineMutation(def, { id: 'old', name: 'Mine' }, runtime).catch((e: unknown) => e)
      expect(error).toMatchObject({ status: 412, message: LIVE_CONFLICT_MESSAGE })
      expect(queryClient.getQueryData(detailKey('old'))).toEqual({ id: 'old', name: 'Existing' })
      expect(send).toHaveBeenCalledTimes(1)
    })

    it('gives up after a few sends when the server keeps refusing an unchanged record', async () => {
      const send = refusedTimes(99)
      const def = based(send)
      const { runtime, queryClient } = setup(def)
      showing(queryClient, () => ({ id: 'old', name: 'Existing' }))
      const wait = vi.fn(async () => {})

      const error = await runOfflineMutation(def, { id: 'old', name: 'Mine' }, { ...runtime, wait }).catch((e: unknown) => e)
      expect(error).toMatchObject({ status: 412, message: LIVE_CONFLICT_MESSAGE })
      expect(send).toHaveBeenCalledTimes(4)
      // Not before the first check; before each later one.
      expect(wait).toHaveBeenCalledTimes(3)
      expect(queryClient.getQueryData(detailKey('old'))).toEqual({ id: 'old', name: 'Existing' })
    })
  })

  it('on 401 keeps the write in the outbox and reports the ended session', async () => {
    const def = upsertDef(async () => { throw httpError(401) })
    const { runtime, outbox, queryClient } = setup(def)
    const onUnauthorized = vi.fn()

    const outcome = await runOfflineMutation(def, { id: 'n1', name: 'New' }, { ...runtime, onUnauthorized })
    expect(outcome).toEqual({ queued: true })
    expect(onUnauthorized).toHaveBeenCalled()
    expect(outbox.getItems()).toHaveLength(1)
    expect(queryClient.getQueryData(detailKey('n1'))).toEqual({ id: 'n1', name: 'New' })
  })

  it('a failing onSuccess after the server accepted the write does not fail the save', async () => {
    const def = upsertDef(async vars => vars)
    def.onSuccess = () => { throw new Error('cache bug') }
    const { runtime } = setup(def)
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})
    await expect(runOfflineMutation(def, { id: 'n1', name: 'New' }, runtime)).resolves.toMatchObject({ queued: false })
    consoleError.mockRestore()
  })
})

describe('applyOptimistic', () => {
  function client(): QueryClient {
    const { queryClient } = makeOutbox([])
    return queryClient
  }

  it('restores exactly the entries the edit touched, and invalidates them', async () => {
    const qc = client()
    qc.setQueryData(['a'], { v: 1 })
    qc.setQueryData(['b'], { v: 1 })
    const untouched = qc.getQueryCache().find({ queryKey: ['b'] })!.state
    const invalidate = vi.spyOn(qc, 'invalidateQueries')

    const rollback = applyOptimistic(qc, () => {
      qc.setQueryData(['a'], { v: 2 })
      qc.setQueryData(['c'], { v: 2 })
    })
    expect(qc.getQueryData(['a'])).toEqual({ v: 2 })
    rollback()
    expect(qc.getQueryData(['a'])).toEqual({ v: 1 })
    expect(qc.getQueryCache().find({ queryKey: ['c'] })).toBeUndefined()
    expect(qc.getQueryCache().find({ queryKey: ['b'] })!.state).toBe(untouched)
    expect(invalidate).toHaveBeenCalledTimes(1)
    const filters = invalidate.mock.calls[0]![0] as { predicate: (query: unknown) => boolean }
    const predicate = filters.predicate
    const queries = qc.getQueryCache().getAll()
    expect(queries.filter(predicate).map(q => q.queryKey)).toEqual([['a']])
  })

  it('undoes a partial edit when the edit throws', () => {
    const qc = client()
    qc.setQueryData(['a'], 1)
    expect(() => applyOptimistic(qc, () => {
      qc.setQueryData(['a'], 2)
      throw new Error('bug')
    })).toThrow('bug')
    expect(qc.getQueryData(['a'])).toBe(1)
  })

  it('is safe when the edited queries are not cached', () => {
    const qc = client()
    const rollback = applyOptimistic(qc, () => {
      qc.setQueryData<number[]>(['missing'], old => old && [...old, 1])
    })
    expect(qc.getQueryCache().getAll()).toHaveLength(0)
    rollback()
  })
})

describe('keepQueuedEditsVisible', () => {
  it('re-applies queued edits after the server data for a query arrives', async () => {
    const def = upsertDef(async vars => vars)
    const { outbox, queryClient } = setup(def, { offline: true })
    await runOfflineMutation(def, { id: 'n1', name: 'Queued' }, { queryClient, outbox, isOffline: () => true })
    keepQueuedEditsVisible(queryClient, outbox.getItems, key => (key === def.key ? def : undefined))

    // A refetch brings the server's list, which does not have the queued item yet.
    await queryClient.fetchQuery({ queryKey: listKey, queryFn: async () => [{ id: 'old', name: 'Server' }] })
    await Promise.resolve()
    expect(queryClient.getQueryData(listKey)).toEqual([{ id: 'n1', name: 'Queued' }, { id: 'old', name: 'Server' }])
  })
})

describe('the base time of a write', () => {
  const at = (iso: string) => Date.parse(iso)
  // Device and server clocks agree in these tests.
  const serverTimeAt = (deviceMs: number) => new Date(Math.floor(deviceMs / 1000) * 1000).toUTCString()

  function setupAged(def: OfflineMutationDef<Vars, Item>, offline = false) {
    const { outbox, queryClient } = makeOutbox([def])
    queryClient.setQueryData<Item[]>(listKey, [{ id: 'old', name: 'Existing' }], { updatedAt: at('2026-11-14T08:00:00Z') })
    queryClient.setQueryData<Item>(detailKey('old'), { id: 'old', name: 'Existing' }, { updatedAt: at('2026-11-14T09:00:00Z') })
    const runtime: OfflineMutationRuntime = { queryClient, outbox, isOffline: () => offline, serverTimeAt }
    return { outbox, queryClient, runtime }
  }

  it('a write that names no baseQueries is sent unchecked, however old the lists its edit touches', async () => {
    const def = upsertDef(async vars => vars)
    const spy = vi.spyOn(def, 'send')
    const { runtime } = setupAged(def)
    await runOfflineMutation(def, { id: 'old', name: 'Renamed' }, runtime)
    expect(spy.mock.calls[0]?.[1]).toMatchObject({ headers: {}, replay: false })
  })

  it('is based on the oldest of the baseQueries', async () => {
    const def = { ...upsertDef(async vars => vars), baseQueries: (vars: Vars) => [detailKey(vars.id), listKey] }
    const spy = vi.spyOn(def, 'send')
    const { runtime } = setupAged(def)
    await runOfflineMutation(def, { id: 'old', name: 'Renamed' }, runtime)
    expect(spy.mock.calls[0]?.[1].headers).toEqual({ 'If-Unmodified-Since': 'Sat, 14 Nov 2026 08:00:00 GMT' })
  })

  it('is based on the baseQueries on screen, not on an older copy nothing reads', async () => {
    const def = { ...upsertDef(async vars => vars), baseQueries: (vars: Vars) => [detailKey(vars.id), listKey] }
    const spy = vi.spyOn(def, 'send')
    const { runtime, queryClient } = setupAged(def)
    const unsubscribe = new QueryObserver(queryClient, { queryKey: detailKey('old'), enabled: false }).subscribe(() => {})
    await runOfflineMutation(def, { id: 'old', name: 'Renamed' }, runtime)
    unsubscribe()
    expect(spy.mock.calls[0]?.[1].headers).toEqual({ 'If-Unmodified-Since': 'Sat, 14 Nov 2026 09:00:00 GMT' })
  })

  it('uses baseQueries (what the form showed) when the definition names them', async () => {
    const def = { ...upsertDef(async vars => vars), baseQueries: (vars: Vars) => [detailKey(vars.id)] }
    const spy = vi.spyOn(def, 'send')
    const { runtime } = setupAged(def)
    await runOfflineMutation(def, { id: 'old', name: 'Renamed' }, runtime)
    expect(spy.mock.calls[0]?.[1].headers).toEqual({ 'If-Unmodified-Since': 'Sat, 14 Nov 2026 09:00:00 GMT' })
  })

  it('is sent unchecked when none of the baseQueries is cached', async () => {
    const def = { ...upsertDef(async vars => vars), baseQueries: () => [] }
    const spy = vi.spyOn(def, 'send')
    const { runtime } = setupAged(def)
    await runOfflineMutation(def, { id: 'old', name: 'Renamed' }, runtime)
    expect(spy.mock.calls[0]?.[1].headers).toEqual({})
  })

  it('a create is sent unchecked: the lists it adds to say nothing about a record the user was shown', async () => {
    const def = { ...upsertDef(async vars => vars), creates: true }
    const spy = vi.spyOn(def, 'send')
    const { runtime } = setupAged(def)
    await runOfflineMutation(def, { id: 'n1', name: 'New' }, runtime)
    expect(spy.mock.calls[0]?.[1].headers).toEqual({})
  })

  it('a write made from no cached data has no bound', async () => {
    const def = upsertDef(async vars => vars)
    const spy = vi.spyOn(def, 'send')
    const { outbox, queryClient } = makeOutbox([def])
    await runOfflineMutation(def, { id: 'n1', name: 'New' }, { queryClient, outbox, isOffline: () => false, serverTimeAt })
    expect(spy.mock.calls[0]?.[1].headers).toEqual({})
  })

  it('a queued write keeps the base time, and optimistic edits do not make cached data look newer', async () => {
    const def = { ...upsertDef(async vars => vars), baseQueries: () => [listKey] }
    const { runtime, outbox, queryClient } = setupAged(def, true)
    await runOfflineMutation(def, { id: 'old', name: 'First' }, runtime)
    await runOfflineMutation(def, { id: 'old', name: 'Second' }, runtime)
    expect(outbox.getItems().map(i => i.baseTime)).toEqual(['Sat, 14 Nov 2026 08:00:00 GMT', 'Sat, 14 Nov 2026 08:00:00 GMT'])
    expect(queryClient.getQueryState(listKey)?.dataUpdatedAt).toBe(at('2026-11-14T08:00:00Z'))
    expect(queryClient.getQueryData(detailKey('old'))).toEqual({ id: 'old', name: 'Second' })
  })
})
