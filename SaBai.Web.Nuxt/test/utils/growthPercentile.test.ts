import { isBelowP3, p3Threshold } from '~/utils/growthPercentile'

describe('isBelowP3', () => {
  it('flags values below the 3rd percentile only', () => {
    expect(isBelowP3('height', 'male', 8, 110)).toBe(true)
    expect(isBelowP3('height', 'male', 8, 125)).toBe(false)
    expect(isBelowP3('weight', 'female', 10, 18)).toBe(true)
    expect(isBelowP3('weight', 'female', 10, 30)).toBe(false)
  })

  it('does not flag the threshold itself', () => {
    expect(isBelowP3('weight', 'male', 5, 15)).toBe(false)
  })

  it('ignores missing, invalid and off-chart values', () => {
    expect(isBelowP3('height', 'male', 8, null)).toBe(false)
    expect(isBelowP3('height', 'male', 8, Number.NaN)).toBe(false)
    expect(isBelowP3('height', 'male', 1, 50)).toBe(false)
    expect(isBelowP3('height', 'male', 30, 50)).toBe(false)
  })

  it('interpolates between whole ages', () => {
    expect(p3Threshold('height', 'male', 2.5)).toBeCloseTo(85.5)
  })
})
