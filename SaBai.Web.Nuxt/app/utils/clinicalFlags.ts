import { isBelowP3Months } from "./growthPercentile";
import { classifyBloodPressure, FEVER_THRESHOLD_C, isFever } from "./vitals";

/*
 * Findings the doctor should not miss, gathered from the visit's vitals and
 * child vitals. Only what is recorded can be flagged: there is no jaundice
 * field, so it cannot appear here.
 */

export interface ClinicalFlag {
  /** Short name shown on the tag. */
  label: string;
  /** Why it was flagged (the reading or note), shown beside the name. */
  detail?: string;
}

export interface FlagVitals {
  height?: number | null;
  weight?: number | null;
  systolic?: number | null;
  diastolic?: number | null;
  temperature?: number | null;
  hemocueCount?: number | null;
  diabetesMellitus?: boolean | null;
  bloodGlucoseFasting?: number | null;
  bloodGlucoseNonFasting?: number | null;
  hba1c?: number | null;
}

export interface FlagChildVitals {
  pallor?: boolean | null;
  scoliosis?: string | null;
}

export interface FlagContext {
  /** Age in years at the visit; the anaemia limits depend on it. */
  age: number;
  gender: string;
  /** Age in whole months at the visit; with height or weight it enables the CDC 3rd-percentile check (2–20 years). */
  ageMonths?: number;
}

export const DIABETES_THRESHOLDS = { fasting: 7, nonFasting: 11.1, hba1c: 6.5 } as const;

/** Haemoglobin below this (g/dL) is flagged as low: WHO anaemia limits by age and sex. */
export function lowHemoglobinLimit({ age, gender }: FlagContext): number {
  if (age < 5) return 11;
  if (age < 12) return 11.5;
  if (age < 15) return 12;
  return gender === "male" ? 13 : 12;
}

/** Scoliosis is free text: blank and "none / normal / no / nil / nad" mean nothing was found. */
export function hasScoliosis(note: string | null | undefined): boolean {
  const text = note?.trim().toLowerCase().replace(/[.!]+$/, "") ?? "";
  if (!text) return false;
  return !/^(none|normal|no|nil|nad|n\/?a|nothing|not seen|absent|negative|-)$/.test(text);
}

export function clinicalFlags(
  vitals: FlagVitals | null | undefined,
  child: FlagChildVitals | null | undefined,
  context: FlagContext,
): ClinicalFlag[] {
  const flags: ClinicalFlag[] = [];

  if (child?.pallor === true) flags.push({ label: "Pallor" });
  if (hasScoliosis(child?.scoliosis)) flags.push({ label: "Scoliosis", detail: child!.scoliosis!.trim() });

  if (vitals) {
    const { systolic, diastolic } = vitals;
    if (systolic != null && diastolic != null) {
      const status = classifyBloodPressure(systolic, diastolic);
      if (status) {
        const label = { HTN: "High blood pressure", "Pre-HTN": "Raised blood pressure", Hypotension: "Hypotension" }[status];
        flags.push({ label, detail: `${systolic}/${diastolic} mmHg` });
      }
    }

    const glucose: string[] = [];
    if (vitals.bloodGlucoseFasting != null && vitals.bloodGlucoseFasting >= DIABETES_THRESHOLDS.fasting)
      glucose.push(`fasting glucose ${vitals.bloodGlucoseFasting} mmol/L`);
    if (vitals.bloodGlucoseNonFasting != null && vitals.bloodGlucoseNonFasting >= DIABETES_THRESHOLDS.nonFasting)
      glucose.push(`non-fasting glucose ${vitals.bloodGlucoseNonFasting} mmol/L`);
    if (vitals.hba1c != null && vitals.hba1c >= DIABETES_THRESHOLDS.hba1c) glucose.push(`HbA1c ${vitals.hba1c}%`);
    if (vitals.diabetesMellitus === true) flags.push({ label: "Diabetes", detail: "known history" });
    if (glucose.length) flags.push({ label: "High blood glucose", detail: glucose.join(", ") });

    const hbLimit = lowHemoglobinLimit(context);
    if (vitals.hemocueCount != null && vitals.hemocueCount < hbLimit)
      flags.push({ label: "Low haemoglobin", detail: `${vitals.hemocueCount} g/dL (below ${hbLimit})` });
    if (isFever(vitals.temperature))
      flags.push({ label: "Fever", detail: `${vitals.temperature} °C (above ${FEVER_THRESHOLD_C})` });

    // CDC 2000 3rd percentile for age and sex (children and teens only; sex is male or female on the chart).
    if (context.ageMonths !== undefined) {
      const sex = context.gender === "female" ? "female" : "male";
      if (isBelowP3Months("height", sex, context.ageMonths, vitals.height))
        flags.push({ label: "Low height", detail: `${vitals.height} cm, below CDC 3rd percentile` });
      if (isBelowP3Months("weight", sex, context.ageMonths, vitals.weight))
        flags.push({ label: "Low weight", detail: `${vitals.weight} kg, below CDC 3rd percentile` });
    }
  }
  return flags;
}
