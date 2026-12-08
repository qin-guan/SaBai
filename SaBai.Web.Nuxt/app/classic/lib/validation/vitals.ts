import { z } from "zod";

/**
 * Largest value of a Postgres `integer` column (systolic, diastolic, heart
 * rate). The API stores these as `int`.
 */
export const INT_MAX = 2_147_483_647;

/**
 * Largest value of `numeric(precision, scale)`, e.g. numeric(5, 2) -> 999.99.
 * Mirrors `HasPrecision(...)` for `Vitals` in `AppDbContext`; a larger value
 * would overflow the column.
 */
export function numericMax(precision: number, scale: number): number {
  return (10 ** precision - 1) / 10 ** scale;
}

/** A blank field is `null` (never 0); anything else is trimmed and parsed. */
function toNumberOrNull(value: unknown): unknown {
  if (value === null || value === undefined) return null;
  if (typeof value === "string") {
    const trimmed = value.trim();
    if (trimmed === "") return null;
    return Number(trimmed); // a valid number, or NaN
  }
  return value;
}

const rawNumber = z.union([z.number(), z.string(), z.null()]).optional();

/**
 * Decimal measurement. The API accepts any decimal and the database rejects
 * values that do not fit the column, so the form checks the column's bound.
 */
const decimalField = (label: string, max: number) =>
  rawNumber.transform(toNumberOrNull).pipe(
    z
      .number({ error: `${label} must be a number` })
      .max(max, { error: `${label} must be at most ${max}` })
      .nullable(),
  );

/** Whole-number measurement within the int4 range. */
const integerField = (label: string) =>
  rawNumber.transform(toNumberOrNull).pipe(
    z
      .number({ error: `${label} must be a number` })
      .int({ error: `${label} must be a whole number` })
      .max(INT_MAX, { error: `${label} must be at most ${INT_MAX}` })
      .nullable(),
  );

/**
 * The vitals form. Only rules the API already accepts or the database would
 * fail on are applied here; the API itself validates nothing beyond the visit
 * id. Blank number inputs parse to `null` and an explicit 0 stays 0.
 */
export const vitalsFormSchema = z.object({
  height: decimalField("Height", numericMax(5, 2)),
  weight: decimalField("Weight", numericMax(5, 2)),
  temperature: decimalField("Body temperature", numericMax(4, 2)),
  systolic: integerField("Systolic blood pressure"),
  diastolic: integerField("Diastolic blood pressure"),
  heartRate: integerField("Heart rate"),
  hemocueCount: decimalField("Hemocue count", numericMax(5, 2)),
  diabetesMellitus: z.boolean().nullable().optional(),
  urineTest: z.string().nullable().optional(),
  bloodGlucoseNonFasting: decimalField(
    "Non-fasting blood glucose",
    numericMax(5, 2),
  ),
  bloodGlucoseFasting: decimalField("Fasting blood glucose", numericMax(5, 2)),
  hba1c: decimalField("HbA1c", numericMax(5, 2)),
  others: z.string().nullable().optional(),
  visitSelect: z.string().optional(),
});

export type VitalsFormInput = z.input<typeof vitalsFormSchema>;
export type VitalsFormOutput = z.output<typeof vitalsFormSchema>;
