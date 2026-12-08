import {
  ageInMonths,
  isBelowP3,
  isBelowP3Months,
  nearestP3,
  p3Threshold,
  p3ThresholdForMonths,
} from '~/utils/growthPercentile'
import { CDC_STATURE_FOR_AGE_P3, CDC_WEIGHT_FOR_AGE_P3 } from '~/utils/data/cdcGrowthP3'

describe('ageInMonths', () => {
  it('counts whole months and drops the leftover days', () => {
    expect(ageInMonths('2020-01-15', '2022-01-14')).toBe(23)
    expect(ageInMonths('2020-01-15', '2022-01-15')).toBe(24)
    expect(ageInMonths('2020-01-15', '2022-02-04')).toBe(24)
  })

  it('is never negative or NaN', () => {
    expect(ageInMonths('2030-01-01', '2020-01-01')).toBe(0)
    expect(ageInMonths('not a date', '2020-01-01')).toBe(0)
  })
})

describe('CDC P3 tables', () => {
  it('cover 24 to 240 months for both sexes, sorted by age', () => {
    for (const table of [CDC_STATURE_FOR_AGE_P3, CDC_WEIGHT_FOR_AGE_P3]) {
      for (const sex of [1, 2] as const) {
        const ages = table[sex].map(([age]) => age)
        expect(ages[0]).toBe(24)
        expect(ages.at(-1)).toBe(240)
        expect([...ages].sort((a, b) => a - b)).toEqual(ages)
      }
    }
  })

  it('picks the nearest row', () => {
    const series = [[24, 80], [24.5, 81], [25.5, 82]] as const
    expect(nearestP3(series, 24)).toBe(80)
    expect(nearestP3(series, 25)).toBe(81)
    expect(nearestP3(series, 100)).toBe(82)
    expect(nearestP3([], 24)).toBeNull()
  })
})

describe('isBelowP3', () => {
  it('flags values below the 3rd percentile only', () => {
    expect(isBelowP3('height', 'male', 8, 110)).toBe(true)
    expect(isBelowP3('height', 'male', 8, 125)).toBe(false)
    expect(isBelowP3('weight', 'female', 10, 18)).toBe(true)
    expect(isBelowP3('weight', 'female', 10, 30)).toBe(false)
  })

  it('does not flag the threshold itself', () => {
    const threshold = p3ThresholdForMonths('weight', 'male', 60)!
    expect(isBelowP3Months('weight', 'male', 60, threshold)).toBe(false)
    expect(isBelowP3Months('weight', 'male', 60, threshold - 0.01)).toBe(true)
  })

  it('ignores missing, invalid and off-chart values', () => {
    expect(isBelowP3('height', 'male', 8, null)).toBe(false)
    expect(isBelowP3('height', 'male', 8, Number.NaN)).toBe(false)
    expect(isBelowP3('height', 'male', 8, 0)).toBe(false)
    expect(isBelowP3('height', 'male', 1, 50)).toBe(false)
    expect(isBelowP3('height', 'male', 30, 50)).toBe(false)
    expect(isBelowP3Months('height', 'male', 23, 50)).toBe(false)
  })

  it('reads the CDC table by months: older children have a higher cut-off', () => {
    expect(p3ThresholdForMonths('height', 'male', 24)).toBeCloseTo(79.91, 1)
    expect(p3ThresholdForMonths('height', 'female', 24)).toBeCloseTo(78.44, 1)
    expect(p3Threshold('height', 'male', 8)!).toBeGreaterThan(p3Threshold('height', 'male', 7)!)
    expect(p3Threshold('weight', 'male', 10.5)!).toBeGreaterThan(p3Threshold('weight', 'male', 10)!)
  })
})
