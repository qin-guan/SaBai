import {
  CDC_STATURE_FOR_AGE_P3,
  CDC_WEIGHT_FOR_AGE_P3,
  type CdcP3Series,
  type CdcSexCode,
} from './data/cdcGrowthP3'

/*
 * 3rd-percentile height (stature) and weight by age and sex, from the CDC 2000
 * growth charts (the NCHS charts shown on the vitals form). The tables hold the
 * published cut-offs by age in months, 24 to 240 (2 to 20 years); the nearest
 * row is used. Like the chart itself this is a guide, not a diagnosis.
 */

export type GrowthGender = 'male' | 'female'

/** The CDC tables cover 24–240 months (2–20 years). */
export const GROWTH_MIN_AGE_MONTHS = 24
export const GROWTH_MAX_AGE_MONTHS = 240
export const GROWTH_MIN_AGE = GROWTH_MIN_AGE_MONTHS / 12
export const GROWTH_MAX_AGE = GROWTH_MAX_AGE_MONTHS / 12

/**
 * Age in whole months on a date (CDC "Agemos" units). Days past the last
 * birthday-month are dropped: 24 months and 20 days counts as 24 months.
 */
export function ageInMonths(dateOfBirth: string | Date, asOf: string | Date = new Date()): number {
  const birth = new Date(dateOfBirth)
  const now = new Date(asOf)
  let months = (now.getFullYear() - birth.getFullYear()) * 12 + (now.getMonth() - birth.getMonth())
  if (now.getDate() < birth.getDate())
    months -= 1
  return Number.isFinite(months) ? Math.max(0, months) : 0
}

const toCdcSex = (gender: GrowthGender): CdcSexCode => (gender === 'male' ? 1 : 2)

/**
 * Nearest CDC table row for the age. The published tables skip most whole-month
 * ages after 24 months (24.0, 24.5, 25.5 ...), so the closest age is used.
 */
export function nearestP3(series: CdcP3Series, months: number): number | null {
  if (series.length === 0)
    return null
  let best = series[0]!
  let bestDistance = Math.abs(best[0] - months)
  for (const point of series.slice(1)) {
    const distance = Math.abs(point[0] - months)
    if (distance < bestDistance) {
      best = point
      bestDistance = distance
    }
    else if (distance > bestDistance) {
      break // sorted by age: it only gets further away
    }
  }
  return best[1]
}

const SERIES = { height: CDC_STATURE_FOR_AGE_P3, weight: CDC_WEIGHT_FOR_AGE_P3 } as const

/** The 3rd-percentile height (cm) or weight (kg) at this age in months, or null outside the tables' ages. */
export function p3ThresholdForMonths(measure: 'height' | 'weight', gender: GrowthGender, months: number): number | null {
  if (!Number.isFinite(months) || months < GROWTH_MIN_AGE_MONTHS || months > GROWTH_MAX_AGE_MONTHS)
    return null
  return nearestP3(SERIES[measure][toCdcSex(gender)], months)
}

/** As `p3ThresholdForMonths`, for an age in years (fractions allowed). */
export function p3Threshold(measure: 'height' | 'weight', gender: GrowthGender, age: number): number | null {
  return p3ThresholdForMonths(measure, gender, age * 12)
}

/** True when the measurement is below the 3rd percentile at this age in months. False when it is missing or the age is off-chart. */
export function isBelowP3Months(measure: 'height' | 'weight', gender: GrowthGender, months: number, value: number | null | undefined): boolean {
  if (value == null || !Number.isFinite(value) || value <= 0)
    return false
  const threshold = p3ThresholdForMonths(measure, gender, months)
  return threshold !== null && value < threshold
}

/** As `isBelowP3Months`, for an age in years (fractions allowed). */
export function isBelowP3(measure: 'height' | 'weight', gender: GrowthGender, age: number, value: number | null | undefined): boolean {
  return isBelowP3Months(measure, gender, age * 12, value)
}
