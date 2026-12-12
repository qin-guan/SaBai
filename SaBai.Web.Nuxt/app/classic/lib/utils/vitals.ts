import {
  GROWTH_CHART_MIN_HEIGHT_CM,
  GROWTH_CHART_MIN_WEIGHT_KG,
} from "~/classic/lib/constants/vitals";
import type { SaBaiAPIDomainGenderKey } from "@sabai/sdk/types";
import {
  calculateAgeInMonths,
  isHeightBelowThirdPercentile,
  isWeightBelowThirdPercentile,
} from "~/classic/lib/utils/growth-charts";

/**
 * Computes BMI from height (cm) and weight (kg), or an explanatory string when either measurement is missing/invalid.
 * Formula for BMI: weight (kg) / (height (m) * height (m))
 */
export function computeBmi(
  height: string | null,
  weight: string | null,
): string {
  const h = height ? Number(height) : NaN;
  const w = weight ? Number(weight) : NaN;
  if (!h || !w || Number.isNaN(h) || Number.isNaN(w)) {
    return "Invalid/Missing Height or Weight";
  }
  const metres = h / 100;
  return (w / (metres * metres)).toFixed(2);
}

/** True when both measurements are present and below the growth chart range. */
export function hasLowHeightAndWeight(
  height: number | null,
  weight: number | null,
): boolean {
  return (
    height !== null &&
    weight !== null &&
    height > 0 &&
    weight > 0 &&
    height < GROWTH_CHART_MIN_HEIGHT_CM &&
    weight < GROWTH_CHART_MIN_WEIGHT_KG
  );
}

/**
 * Formats systolic/diastolic readings as "120 / 80", using a dash for an
 * individually missing value. When both are missing, returns a single "-" so it
 * matches the placeholder used for every other empty vital.
 */
export function formatBloodPressure(
  systolic: number | null | undefined,
  diastolic: number | null | undefined,
): string {
  if (systolic == null && diastolic == null) return "-";
  return `${systolic ?? "-"} / ${diastolic ?? "-"}`;
}

/**
 * Formats the nullable "diabetes mellitus" tri-state used in the legacy app.
 */
export function formatDiabetes(value: boolean | null): string {
  if (value === null || value === undefined) {
    return "Not Applicable";
  }
  return value ? "Yes" : "No";
}

/**
 * Blood pressure thresholds to categorise readings.
 */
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
 * when either reading reaches its threshold. Returns null when no threshold is
 * reached. High readings win over low ones.
 */
export function classifyBloodPressure(
  systolic: number,
  diastolic: number,
): BloodPressureStatus {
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

/**
 * Explains which thresholds triggered a blood pressure flag.
 */
export function describeBloodPressureThreshold(
  status: BloodPressureStatus,
): string | null {
  if (status === null) return null;

  const { systolic: lowSystolic, diastolic: lowDiastolic } =
    BP_THRESHOLDS.hypotension;
  const { systolic: preSystolic, diastolic: preDiastolic } =
    BP_THRESHOLDS.preHypertension;
  const { systolic: htnSystolic, diastolic: htnDiastolic } =
    BP_THRESHOLDS.hypertension;

  if (status === "HTN") {
    return `Flagged when systolic ≥ ${htnSystolic} mmHg or diastolic ≥ ${htnDiastolic} mmHg`;
  }

  if (status === "Pre-HTN") {
    return `Flagged when systolic is ≥ ${preSystolic} and < ${htnSystolic} mmHg or diastolic is ≥ ${preDiastolic} and < ${htnDiastolic} mmHg`;
  }

  return `Flagged when systolic ≤ ${lowSystolic} mmHg or diastolic ≤ ${lowDiastolic} mmHg`;
}

export function isFever(temperatureC: number | null | undefined): boolean {
  if (temperatureC == null || Number.isNaN(temperatureC)) return false;
  return temperatureC > FEVER_THRESHOLD_C;
}

export function isTachycardia(heartRateBpm: number | null | undefined): boolean {
  if (heartRateBpm == null || Number.isNaN(heartRateBpm)) return false;
  return heartRateBpm > TACHYCARDIA_THRESHOLD_BPM;
}

export type ClinicalFlagSeverity = "warning" | "danger";

export type ClinicalFlag = {
  id: string;
  label: string;
  detail: string;
  severity: ClinicalFlagSeverity;
};

type VitalFlagInput = {
  systolic?: number | null;
  diastolic?: number | null;
  temperature?: number | string | null;
  heartRate?: number | string | null;
  height?: number | string | null;
  weight?: number | string | null;
  dateOfBirth?: Date | string | null;
  gender?: SaBaiAPIDomainGenderKey | null;
  asOf?: Date;
};

function toOptionalNumber(
  value: number | string | null | undefined,
): number | null {
  if (value == null || value === "") return null;
  const parsed = typeof value === "number" ? value : Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

/**
 * Builds the clinical warning badges derived from a visit's vitals readings.
 * Used by the vitals form and the consults summary panel.
 */
export function collectVitalClinicalFlags(
  input: VitalFlagInput,
): ClinicalFlag[] {
  const flags: ClinicalFlag[] = [];
  const systolic = toOptionalNumber(input.systolic);
  const diastolic = toOptionalNumber(input.diastolic);
  const temperature = toOptionalNumber(input.temperature);
  const heartRate = toOptionalNumber(input.heartRate);
  const height = toOptionalNumber(input.height);
  const weight = toOptionalNumber(input.weight);

  if (systolic !== null && diastolic !== null) {
    const bpStatus = classifyBloodPressure(systolic, diastolic);
    if (bpStatus !== null) {
      flags.push({
        id: bpStatus.toLowerCase(),
        label: bpStatus,
        detail: describeBloodPressureThreshold(bpStatus)!,
        severity: bpStatus === "Pre-HTN" ? "warning" : "danger",
      });
    }
  }

  if (isFever(temperature)) {
    flags.push({
      id: "fever",
      label: "Fever",
      detail: `Flagged when temperature > ${FEVER_THRESHOLD_C} °C`,
      severity: "danger",
    });
  }

  if (isTachycardia(heartRate)) {
    flags.push({
      id: "tachycardia",
      label: "Tachycardia",
      detail: `Flagged when heart rate > ${TACHYCARDIA_THRESHOLD_BPM} BPM`,
      severity: "danger",
    });
  }

  if (input.dateOfBirth && input.gender) {
    const ageMonths = calculateAgeInMonths(
      new Date(input.dateOfBirth),
      input.asOf ?? new Date(),
    );

    if (isHeightBelowThirdPercentile(height, input.gender, ageMonths)) {
      flags.push({
        id: "low-height",
        label: "Low Height",
        detail:
          "Height is below the CDC stature-for-age 3rd percentile for age and sex",
        severity: "warning",
      });
    }

    if (isWeightBelowThirdPercentile(weight, input.gender, ageMonths)) {
      flags.push({
        id: "low-weight",
        label: "Low Weight",
        detail:
          "Weight is below the CDC weight-for-age 3rd percentile for age and sex",
        severity: "warning",
      });
    }
  }

  return flags;
}

/** Whether a flag is a blood pressure flag (shown beside the BP fields). */
export const isBloodPressureFlag = (flag: ClinicalFlag) =>
  ["hypotension", "pre-htn", "htn"].includes(flag.id);

/** Whether a flag is a heart-rate flag (shown beside the HR field). */
export const isHeartRateFlag = (flag: ClinicalFlag) => flag.id === "tachycardia";

/**
 * Maps the recorded scoliosis text to the Yes/No wording of the consults flags
 * panel. Upstream registration stores "normal" / "abnormal"; this API holds free
 * text (the Nuxt form), so blank is unset, a plain negative ("none", "nil",
 * "no", ...) is No and any other finding is Yes.
 */
export function formatScoliosisFlag(
  value: string | null | undefined,
): "Yes" | "No" | null {
  const text =
    value
      ?.trim()
      .toLowerCase()
      .replace(/[.!]+$/, "") ?? "";
  if (!text) return null;
  if (text === "abnormal") return "Yes";
  return /^(normal|none|no|nil|nad|n\/?a|nothing|not seen|absent|negative|-)$/.test(
    text,
  )
    ? "No"
    : "Yes";
}
