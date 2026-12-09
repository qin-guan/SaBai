import { describe, expect, it } from 'vitest'
import {
  describeVisitHistory,
  formatMonthYear,
  frameDifference,
  isGoodLight,
  isHoldingStill,
  matchPercent,
  meanLuma,
  splitLatinKhmerName,
} from '~/utils/scanFace'

const frame = (...rgb: [number, number, number][]) => rgb.flatMap(([r, g, b]) => [r, g, b, 255])

describe('splitLatinKhmerName', () => {
  it('puts the Latin name first and the Khmer name beside it', () => {
    expect(splitLatinKhmerName('Sokha Chan សុខា ចាន់')).toEqual({ primary: 'Sokha Chan', khmer: 'សុខា ចាន់' })
    expect(splitLatinKhmerName('សុខា ចាន់ Sokha Chan')).toEqual({ primary: 'Sokha Chan', khmer: 'សុខា ចាន់' })
  })

  it('drops brackets and separators left empty', () => {
    expect(splitLatinKhmerName('Sokha Chan (សុខា ចាន់)')).toEqual({ primary: 'Sokha Chan', khmer: 'សុខា ចាន់' })
    expect(splitLatinKhmerName('Sokha Chan / សុខា')).toEqual({ primary: 'Sokha Chan', khmer: 'សុខា' })
  })

  it('keeps a name in one script whole', () => {
    expect(splitLatinKhmerName('Sokha Chan')).toEqual({ primary: 'Sokha Chan', khmer: '' })
    expect(splitLatinKhmerName('សុខា ចាន់')).toEqual({ primary: 'សុខា ចាន់', khmer: '' })
    expect(splitLatinKhmerName(null)).toEqual({ primary: '', khmer: '' })
  })
})

describe('formatMonthYear', () => {
  it('shows the short month and year', () => {
    expect(formatMonthYear('2026-03-14T08:00:00Z')).toBe('Mar 2026')
  })
})

describe('matchPercent', () => {
  it('rounds and clamps', () => {
    expect(matchPercent(0.936)).toBe(94)
    expect(matchPercent(1.2)).toBe(100)
    expect(matchPercent(-0.1)).toBe(0)
  })
})

describe('describeVisitHistory', () => {
  it('combines the last visit and the count', () => {
    expect(describeVisitHistory('2026-03-14T08:00:00Z', 3)).toBe('Last visit Mar 2026 · 3 visits')
    expect(describeVisitHistory('2026-03-14T08:00:00Z', 1)).toBe('Last visit Mar 2026 · 1 visit')
  })

  it('shows what is known while the count loads', () => {
    expect(describeVisitHistory('2026-03-14T08:00:00Z', null)).toBe('Last visit Mar 2026')
  })

  it('says when there are no visits', () => {
    expect(describeVisitHistory(null, 0)).toBe('No previous visits')
    expect(describeVisitHistory(null, null)).toBe('No previous visits')
  })
})

describe('camera checks', () => {
  it('measures brightness', () => {
    expect(meanLuma(frame([0, 0, 0]))).toBe(0)
    expect(meanLuma(frame([255, 255, 255]))).toBeCloseTo(1)
    expect(meanLuma([])).toBe(0)
  })

  it('needs light that is neither dark nor washed out', () => {
    expect(isGoodLight(0.1)).toBe(false)
    expect(isGoodLight(0.5)).toBe(true)
    expect(isGoodLight(0.95)).toBe(false)
  })

  it('counts a frame as still when little changes', () => {
    const a = frame([100, 100, 100], [120, 120, 120])
    const b = frame([102, 101, 100], [119, 121, 120])
    const c = frame([200, 200, 200], [10, 10, 10])
    expect(isHoldingStill(frameDifference(a, b))).toBe(true)
    expect(isHoldingStill(frameDifference(a, c))).toBe(false)
    expect(frameDifference([], [])).toBe(1)
  })
})
