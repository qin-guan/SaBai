/*
 * 3rd-percentile height (stature) and weight by age, read from the CDC 2000
 * growth charts (the NCHS charts shown on the vitals form), ages 2–18. Values
 * between whole years are interpolated. Like the chart itself this is a guide,
 * not a diagnosis.
 */

export type GrowthGender = 'male' | 'female'

const FIRST_AGE = 2

/** Index 0 is age 2, through age 18. */
const P3 = {
  male: {
    height: [82.0, 89.0, 95.4, 101.6, 107.5, 113.1, 118.4, 123.4, 128.0, 132.4, 137.5, 143.5, 150.2, 156.0, 160.0, 162.0, 163.0],
    weight: [10.5, 12.1, 13.7, 15.0, 16.4, 18.0, 19.7, 21.5, 23.4, 25.6, 28.4, 32.4, 37.5, 42.8, 47.5, 51.0, 52.8],
  },
  female: {
    height: [80.3, 87.4, 94.0, 100.0, 105.9, 111.6, 117.1, 122.5, 127.7, 133.2, 139.3, 144.5, 148.0, 149.7, 150.5, 151.0, 151.2],
    weight: [10.0, 11.6, 13.0, 14.3, 15.8, 17.3, 19.0, 21.0, 23.0, 25.5, 29.0, 33.5, 37.7, 40.5, 42.2, 43.0, 43.5],
  },
} as const

export const GROWTH_MIN_AGE = FIRST_AGE
export const GROWTH_MAX_AGE = FIRST_AGE + P3.male.height.length - 1

function interpolate(table: readonly number[], age: number): number {
  const position = Math.min(Math.max(age, GROWTH_MIN_AGE), GROWTH_MAX_AGE) - FIRST_AGE
  const lower = Math.floor(position)
  const upper = Math.min(lower + 1, table.length - 1)
  return table[lower]! + (table[upper]! - table[lower]!) * (position - lower)
}

/** The 3rd-percentile height (cm) or weight (kg) at this age, or null outside the chart's ages. */
export function p3Threshold(measure: 'height' | 'weight', gender: GrowthGender, age: number): number | null {
  if (!Number.isFinite(age) || age < GROWTH_MIN_AGE || age > GROWTH_MAX_AGE + 1)
    return null
  return interpolate(P3[gender][measure], age)
}

/** True when the measurement is below the 3rd percentile for the age and gender. False when it is missing or the age is off-chart. */
export function isBelowP3(measure: 'height' | 'weight', gender: GrowthGender, age: number, value: number | null | undefined): boolean {
  if (value == null || !Number.isFinite(value) || value <= 0)
    return false
  const threshold = p3Threshold(measure, gender, age)
  return threshold !== null && value < threshold
}
