import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  CONSOLE_GREETING,
  createClickBurst,
  createSequenceMatcher,
  isLateClinicHour,
  isNyanForced,
  KONAMI_SEQUENCE,
  LATE_NIGHT_NOTE,
  setNyanForced,
  toggleNyanForced,
  VERSION_WHISPERS,
  versionWhisperFor,
} from '~/utils/easterEggs'

function memoryStorage(): Storage {
  const map = new Map<string, string>()
  return {
    get length() {
      return map.size
    },
    clear: () => map.clear(),
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => {
      map.set(key, String(value))
    },
    removeItem: (key: string) => {
      map.delete(key)
    },
    key: (index: number) => [...map.keys()][index] ?? null,
  }
}

describe('createSequenceMatcher', () => {
  it('fires only when the full sequence is entered', () => {
    const match = createSequenceMatcher(KONAMI_SEQUENCE)
    for (const key of KONAMI_SEQUENCE.slice(0, -1))
      expect(match(key)).toBe(false)
    expect(match(KONAMI_SEQUENCE.at(-1)!)).toBe(true)
  })

  it('treats letter case as the same step and can restart on the first key', () => {
    const match = createSequenceMatcher(['b', 'a'])
    expect(match('B')).toBe(false)
    expect(match('A')).toBe(true)
    expect(match('b')).toBe(false)
    expect(match('x')).toBe(false)
    expect(match('b')).toBe(false)
    expect(match('a')).toBe(true)
  })
})

describe('createClickBurst', () => {
  afterEach(() => {
    vi.useRealTimers()
  })

  it('needs the full burst inside the window', () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-03-10T10:00:00Z'))
    const burst = createClickBurst(3, 1000)

    expect(burst()).toBe(false)
    expect(burst()).toBe(false)
    expect(burst()).toBe(true)
  })

  it('resets when the window expires', () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-03-10T10:00:00Z'))
    const burst = createClickBurst(3, 1000)

    expect(burst()).toBe(false)
    expect(burst()).toBe(false)
    vi.setSystemTime(new Date('2026-03-10T10:00:01.5Z'))
    expect(burst()).toBe(false)
    expect(burst()).toBe(false)
    expect(burst()).toBe(true)
  })
})

describe('nyan session flag', () => {
  it('toggles through the supplied storage', () => {
    const storage = memoryStorage()
    expect(isNyanForced(storage)).toBe(false)
    expect(toggleNyanForced(storage)).toBe(true)
    expect(isNyanForced(storage)).toBe(true)
    setNyanForced(false, storage)
    expect(isNyanForced(storage)).toBe(false)
  })
})

describe('late clinic hour and whispers', () => {
  it('flags late evening and early morning', () => {
    expect(isLateClinicHour(new Date('2026-03-10T21:59:00'))).toBe(false)
    expect(isLateClinicHour(new Date('2026-03-10T22:00:00'))).toBe(true)
    expect(isLateClinicHour(new Date('2026-03-10T03:30:00'))).toBe(true)
    expect(isLateClinicHour(new Date('2026-03-10T05:00:00'))).toBe(false)
    expect(LATE_NIGHT_NOTE.length).toBeGreaterThan(0)
    expect(CONSOLE_GREETING).toContain("Sa'Bai")
  })

  it('picks a stable whisper for a given day', () => {
    const a = versionWhisperFor(new Date('2026-03-10T12:00:00Z'))
    const b = versionWhisperFor(new Date('2026-03-10T23:00:00Z'))
    expect(a).toBe(b)
    expect(VERSION_WHISPERS).toContain(a)
  })
})
