import { effectScope, nextTick, ref } from 'vue'
import useDebounce from '~/classic/hooks/useDebounce'
import { useSaveOnWrite } from '~/classic/hooks/useSaveOnWrite'
import { useToggle } from '~/classic/lib/hooks/useToggle'

function memoryStorage() {
  const items = new Map<string, string>()
  return {
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => void items.set(key, value),
    removeItem: (key: string) => void items.delete(key),
  }
}

beforeEach(() => {
  vi.useFakeTimers()
  const storage = memoryStorage()
  vi.stubGlobal('localStorage', storage)
  vi.stubGlobal('window', { setTimeout, clearTimeout, localStorage: storage })
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('useDebounce', () => {
  it('follows the value after the delay, restarting on each change', async () => {
    const scope = effectScope()
    const value = ref('a')
    const debounced = scope.run(() => useDebounce(value, 300))!
    expect(debounced.value).toBe('a')

    value.value = 'b'
    await nextTick()
    vi.advanceTimersByTime(200)
    value.value = 'c'
    await nextTick()
    vi.advanceTimersByTime(200)
    expect(debounced.value).toBe('a')
    vi.advanceTimersByTime(100)
    expect(debounced.value).toBe('c')
    scope.stop()
  })
})

describe('useSaveOnWrite', () => {
  it('writes the initial value at once and later values after the delay', async () => {
    const scope = effectScope()
    const [value, setValue] = scope.run(() => useSaveOnWrite('form', { name: '' }))!
    expect(localStorage.getItem('form')).toBe('{"name":""}')

    setValue({ name: 'x' })
    setValue(previous => ({ name: `${previous.name}y` }))
    expect(value.value).toEqual({ name: 'xy' })
    await nextTick()
    vi.advanceTimersByTime(999)
    expect(localStorage.getItem('form')).toBe('{"name":""}')
    vi.advanceTimersByTime(1)
    await nextTick()
    expect(localStorage.getItem('form')).toBe('{"name":"xy"}')
    scope.stop()
  })

  it('reads the stored value, under a key that includes the dependencies', () => {
    localStorage.setItem('form_dep1=7_dep2=a', '{"name":"stored"}')
    const scope = effectScope()
    const [value] = scope.run(() => useSaveOnWrite('form', { name: '' }, [7, 'a']))!
    expect(value.value).toEqual({ name: 'stored' })
    scope.stop()
  })

  it('falls back to the initial value when the stored one is unreadable', () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    localStorage.setItem('form', '{')
    const scope = effectScope()
    const [value] = scope.run(() => useSaveOnWrite('form', { name: 'initial' }))!
    expect(value.value).toEqual({ name: 'initial' })
    scope.stop()
  })

  it('clear removes the stored value and resets the state', async () => {
    const scope = effectScope()
    const initial = { name: '' }
    const [value, setValue, clear] = scope.run(() => useSaveOnWrite('form', initial, [], 0))!
    setValue({ name: 'x' })
    await nextTick()
    vi.advanceTimersByTime(0)
    await nextTick()
    expect(localStorage.getItem('form')).toBe('{"name":"x"}')

    clear()
    expect(localStorage.getItem('form')).toBeNull()
    expect(value.value).toBe(initial)
    scope.stop()
  })
})

describe('useToggle', () => {
  it('toggles and sets', () => {
    const [value, toggle, set] = useToggle(false)
    toggle()
    expect(value.value).toBe(true)
    set(false)
    expect(value.value).toBe(false)
    set(previous => !previous)
    expect(value.value).toBe(true)
  })
})
