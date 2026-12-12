import { cleanKhmerText, normalizeKhmerDigits } from "./khmer";

/**
 * Computes BMI from height (cm) and weight (kg), or an explanatory string when either measurement is missing/invalid.
 * Formula for BMI: weight (kg) / (height (m) * height (m))
 */
export function computeBmi(height: string | number | null, weight: string | number | null): string {
  // Numbers are accepted too: this runs on every keystroke, so it must never throw.
  const h = height ? Number(normalizeKhmerDigits(cleanKhmerText(String(height)))) : NaN;
  const w = weight ? Number(normalizeKhmerDigits(cleanKhmerText(String(weight)))) : NaN;
  if (!h || !w || Number.isNaN(h) || Number.isNaN(w)) {
    return "Needs height and weight";
  }
  const metres = h / 100;
  return (w / (metres * metres)).toFixed(2);
}

/**
 * Formats systolic/diastolic readings as "120 / 80", using a dash for an
 * individually missing value. When both are missing, returns a single "-".
 */
export function formatBloodPressure(
  systolic: number | null | undefined,
  diastolic: number | null | undefined,
): string {
  if (systolic == null && diastolic == null) return "-";
  return `${systolic ?? "-"} / ${diastolic ?? "-"}`;
}

/** Formats the nullable "diabetes mellitus" tri-state used in the legacy app. */
export function formatDiabetes(value: boolean | null | undefined): string {
  if (value === null || value === undefined) {
    return "Not applicable";
  }
  return value ? "Yes" : "No";
}

/** Blood pressure thresholds to categorise readings. */
export const BP_THRESHOLDS = {
  hypotension: { systolic: 90, diastolic: 60 },
  preHypertension: { systolic: 140, diastolic: 90 },
  hypertension: { systolic: 160, diastolic: 100 },
} as const;

/** Body temperature (°C) above this value is flagged as fever. */
export const FEVER_THRESHOLD_C = 37.5;

/** Heart rate (BPM) above this value is flagged as tachycardia. */
export const TACHYCARDIA_THRESHOLD_BPM = 100;

export type BloodPressureStatus = "Hypotension" | "Pre-HTN" | "HTN" | null;

/**
 * Classifies systolic/diastolic readings as "HTN", "Pre-HTN" or "Hypotension"
 * (systolic ≤ 90 or diastolic ≤ 60) when either reading reaches its threshold.
 * High readings win over low ones. Returns null when no threshold is reached.
 */
export function classifyBloodPressure(systolic: number, diastolic: number): BloodPressureStatus {
  if (
    systolic >= BP_THRESHOLDS.hypertension.systolic ||
    diastolic >= BP_THRESHOLDS.hypertension.diastolic
  ) {
    return "HTN";
  }

  if (
    systolic >= BP_THRESHOLDS.preHypertension.systolic ||
    diastolic >= BP_THRESHOLDS.preHypertension.diastolic
  ) {
    return "Pre-HTN";
  }

  if (
    systolic <= BP_THRESHOLDS.hypotension.systolic ||
    diastolic <= BP_THRESHOLDS.hypotension.diastolic
  ) {
    return "Hypotension";
  }

  return null;
}

/** Explains which thresholds triggered a blood pressure flag. */
export function describeBloodPressureThreshold(status: BloodPressureStatus): string | null {
  if (status === null) return null;

  const { systolic: lowSystolic, diastolic: lowDiastolic } = BP_THRESHOLDS.hypotension;
  const { systolic: preSystolic, diastolic: preDiastolic } = BP_THRESHOLDS.preHypertension;
  const { systolic: htnSystolic, diastolic: htnDiastolic } = BP_THRESHOLDS.hypertension;

  if (status === "HTN") {
    return `Flagged when systolic ≥ ${htnSystolic} mmHg or diastolic ≥ ${htnDiastolic} mmHg`;
  }

  if (status === "Pre-HTN") {
    return `Flagged when systolic is ≥ ${preSystolic} and < ${htnSystolic} mmHg or diastolic is ≥ ${preDiastolic} and < ${htnDiastolic} mmHg`;
  }

  return `Flagged when systolic ≤ ${lowSystolic} mmHg or diastolic ≤ ${lowDiastolic} mmHg`;
}

/** Fever: temperature above `FEVER_THRESHOLD_C`. Missing or invalid readings are not fever. */
export function isFever(temperatureC: number | null | undefined): boolean {
  if (temperatureC == null || Number.isNaN(temperatureC)) return false;
  return temperatureC > FEVER_THRESHOLD_C;
}

/** Tachycardia: heart rate above `TACHYCARDIA_THRESHOLD_BPM`. Missing or invalid readings are not tachycardia. */
export function isTachycardia(heartRateBpm: number | null | undefined): boolean {
  if (heartRateBpm == null || Number.isNaN(heartRateBpm)) return false;
  return heartRateBpm > TACHYCARDIA_THRESHOLD_BPM;
}
