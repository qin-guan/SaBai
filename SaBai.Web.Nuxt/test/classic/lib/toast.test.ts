import { effectScope, nextTick } from 'vue'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  ActionType,
  TOAST_LIMIT,
  defaultTimeouts,
  getToasterState,
  mergeToasts,
  reducer,
  useStore,
} from '~/classic/lib/toast/store'
import { toast } from '~/classic/lib/toast/toast'
import { useToaster } from '~/classic/lib/toast/useToaster'
import { withUnits } from '~/classic/lib/toast/utils'

const ids = (toasterId?: string) => getToasterState(toasterId).toasts.map((t) => t.id)

beforeEach(() => {
  vi.useFakeTimers()
})

afterEach(() => {
  toast.remove()
  vi.useRealTimers()
})

describe('toast', () => {
  it('adds toasts newest first, with the type of the handler', () => {
    const a = toast('blank')
    const b = toast.success('ok')
    const c = toast.error('bad')
    const d = toast.loading('wait')
    const e = toast.custom('custom')

    expect(ids()).toEqual([e, d, c, b, a])
    expect(getToasterState().toasts.map((t) => t.type)).toEqual([
      'custom',
      'loading',
      'error',
      'success',
      'blank',
    ])
    expect(getToasterState().toasts[0]).toMatchObject({
      visible: true,
      dismissed: false,
      pauseDuration: 0,
      ariaProps: { role: 'status', 'aria-live': 'polite' },
    })
  })

  it('updates the toast that already has the id', () => {
    const id = toast.loading('Saving', { id: 'save' })
    toast.success('Saved', { id })

    expect(ids()).toEqual(['save'])
    expect(getToasterState().toasts[0]).toMatchObject({ type: 'success', message: 'Saved' })
  })

  it('keeps at most 20 toasts', () => {
    for (let i = 0; i < TOAST_LIMIT + 5; i++) toast(`toast ${i}`)

    expect(getToasterState().toasts).toHaveLength(20)
    expect(getToasterState().toasts[0]?.message).toBe('toast 24')
  })

  it('sends a toast to the toaster named by toasterId', () => {
    const inModal = toast.error('in modal', { toasterId: 'modal' })
    const inPage = toast.error('in page')

    expect(ids('modal')).toEqual([inModal])
    expect(ids()).toEqual([inPage])

    // An update without toasterId finds the toaster that holds the toast.
    toast.success('done', { id: inModal })
    expect(ids('modal')).toEqual([inModal])
    expect(ids()).toEqual([inPage])
  })

  it('dismisses one toast, all toasts, or the toasts of one toaster', () => {
    const a = toast('a')
    const b = toast('b')
    toast('c', { toasterId: 'modal' })

    toast.dismiss(a)
    expect(getToasterState().toasts.find((t) => t.id === a)).toMatchObject({
      visible: false,
      dismissed: true,
    })
    expect(getToasterState().toasts.find((t) => t.id === b)?.visible).toBe(true)

    toast.dismissAll('modal')
    expect(getToasterState('modal').toasts[0]?.visible).toBe(false)
    expect(getToasterState().toasts.find((t) => t.id === b)?.visible).toBe(true)

    toast.dismiss()
    expect(getToasterState().toasts.every((t) => !t.visible)).toBe(true)
  })

  it('removes one toast, the toasts of one toaster, or all toasts', () => {
    const a = toast('a')
    const b = toast('b')
    toast('c', { toasterId: 'modal' })

    toast.remove(a)
    expect(ids()).toEqual([b])

    toast.removeAll('modal')
    expect(ids('modal')).toEqual([])
    expect(ids()).toEqual([b])

    toast.remove()
    expect(ids()).toEqual([])
  })

  it('turns the loading toast of a promise into success or error', async () => {
    const ok = toast.promise(Promise.resolve('value'), {
      loading: 'Loading',
      success: (value) => `Got ${value}`,
      error: 'Failed',
    })
    expect(getToasterState().toasts[0]).toMatchObject({ type: 'loading', message: 'Loading' })
    await ok
    await Promise.resolve()
    expect(getToasterState().toasts[0]).toMatchObject({ type: 'success', message: 'Got value' })

    toast.remove()
    const failing = toast.promise(() => Promise.reject(new Error('no')), {
      loading: 'Loading',
      error: (e: Error) => `Failed: ${e.message}`,
    })
    await failing.catch(() => {})
    await Promise.resolve()
    expect(getToasterState().toasts[0]).toMatchObject({ type: 'error', message: 'Failed: no' })
  })
})

describe('reducer', () => {
  it('adds the time paused to every toast when the pause ends', () => {
    toast('a')
    const paused = reducer(getToasterState(), { type: ActionType.START_PAUSE, time: 1000 })
    expect(paused.pausedAt).toBe(1000)

    const resumed = reducer(paused, { type: ActionType.END_PAUSE, time: 1750 })
    expect(resumed.pausedAt).toBeUndefined()
    expect(resumed.toasts[0]?.pauseDuration).toBe(750)
  })
})

describe('mergeToasts', () => {
  it('uses the default durations', () => {
    expect(defaultTimeouts).toEqual({
      blank: 4000,
      error: 4000,
      success: 2000,
      loading: Infinity,
      custom: 4000,
    })
    toast.success('ok')
    expect(mergeToasts(getToasterState().toasts)[0]?.duration).toBe(2000)
  })

  it('prefers the toast, then the options of its type, then the general options', () => {
    toast.success('own', { duration: 10, style: { color: 'red' } })
    toast.success('by type')
    toast.error('general')

    const [general, byType, own] = mergeToasts(getToasterState().toasts, {
      duration: 300,
      className: 'general',
      style: { color: 'blue', margin: '1px' },
      success: { duration: 200, style: { color: 'green' } },
    })

    expect(own).toMatchObject({ duration: 10, style: { color: 'red', margin: '1px' } })
    expect(byType).toMatchObject({ duration: 200, style: { color: 'green', margin: '1px' } })
    expect(general).toMatchObject({
      duration: 300,
      className: 'general',
      style: { color: 'blue', margin: '1px' },
    })
  })
})

describe('useStore', () => {
  it('follows the toaster it is given', async () => {
    const scope = effectScope()
    const state = scope.run(() => useStore({ duration: 100 }, 'modal'))!

    toast('elsewhere')
    expect(state.value.toasts).toEqual([])

    toast('here', { toasterId: 'modal' })
    expect(state.value.toasts).toHaveLength(1)
    expect(state.value.toasts[0]?.duration).toBe(100)

    scope.stop()
    toast('after stop', { toasterId: 'modal' })
    expect(state.value.toasts).toHaveLength(1)
  })
})

describe('useToaster', () => {
  it('dismisses a toast after its duration and removes it one second later', async () => {
    const scope = effectScope()
    const { toasts } = scope.run(() => useToaster())!

    const id = toast.success('ok')
    await nextTick()
    expect(toasts.value[0]).toMatchObject({ id, visible: true })

    vi.advanceTimersByTime(1999)
    await nextTick()
    expect(toasts.value[0]?.visible).toBe(true)

    vi.advanceTimersByTime(1)
    await nextTick()
    expect(toasts.value[0]).toMatchObject({ visible: false, dismissed: true })

    vi.advanceTimersByTime(999)
    await nextTick()
    expect(toasts.value).toHaveLength(1)

    vi.advanceTimersByTime(1)
    await nextTick()
    expect(toasts.value).toEqual([])
    scope.stop()
  })

  it('never dismisses a loading toast and waits while paused', async () => {
    const scope = effectScope()
    const { toasts, handlers } = scope.run(() => useToaster())!

    toast.loading('wait')
    const id = toast.error('bad')
    await nextTick()

    vi.advanceTimersByTime(3000)
    handlers.startPause()
    await nextTick()
    vi.advanceTimersByTime(10_000)
    await nextTick()
    expect(toasts.value.find((t) => t.id === id)?.visible).toBe(true)

    handlers.endPause()
    await nextTick()
    vi.advanceTimersByTime(999)
    await nextTick()
    expect(toasts.value.find((t) => t.id === id)?.visible).toBe(true)
    vi.advanceTimersByTime(1)
    await nextTick()
    expect(toasts.value.find((t) => t.id === id)?.visible).toBe(false)

    vi.advanceTimersByTime(60_000)
    await nextTick()
    expect(toasts.value.map((t) => t.type)).toEqual(['loading'])
    scope.stop()
  })

  it('offsets a toast by the heights of the visible toasts above it, plus the gutter', async () => {
    const scope = effectScope()
    const { toasts, handlers } = scope.run(() => useToaster())!

    const first = toast('first')
    const second = toast('second')
    const third = toast('third')
    handlers.updateHeight(first, 40)
    handlers.updateHeight(second, 50)
    handlers.updateHeight(third, 60)
    await nextTick()

    const byId = (id: string) => toasts.value.find((t) => t.id === id)!
    // Newest on top.
    expect(handlers.calculateOffset(byId(third))).toBe(0)
    expect(handlers.calculateOffset(byId(second))).toBe(68)
    expect(handlers.calculateOffset(byId(first))).toBe(126)
    expect(handlers.calculateOffset(byId(first), { gutter: 0 })).toBe(110)
    expect(handlers.calculateOffset(byId(third), { reverseOrder: true })).toBe(106)
    expect(handlers.calculateOffset(byId(first), { reverseOrder: true })).toBe(0)

    toast.dismiss(second)
    await nextTick()
    expect(handlers.calculateOffset(byId(first))).toBe(68)
    scope.stop()
  })
})

describe('withUnits', () => {
  it('adds px to numbers as React does', () => {
    expect(withUnits({ top: 16, zIndex: 9999, opacity: 0, left: 0, width: '50%' })).toEqual({
      top: '16px',
      zIndex: 9999,
      opacity: 0,
      left: 0,
      width: '50%',
    })
  })
})
