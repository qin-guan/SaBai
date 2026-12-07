import { classifyBloodPressure } from "./vitals";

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
  /** Age in years at the visit; low blood pressure and anaemia limits depend on it. */
  age: number;
  gender: string;
}

/** Adult low blood pressure; children's normal range varies with age, so it is not judged for them. */
export const LOW_BP = { systolic: 90, diastolic: 60 } as const;
export const FEVER_CELSIUS = 38;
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
        flags.push({
          label: status === "HTN" ? "High blood pressure" : "Raised blood pressure",
          detail: `${systolic}/${diastolic} mmHg`,
        });
      } else if (context.age >= 18 && (systolic < LOW_BP.systolic || diastolic < LOW_BP.diastolic)) {
        flags.push({ label: "Low blood pressure", detail: `${systolic}/${diastolic} mmHg` });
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
    if (vitals.temperature != null && vitals.temperature >= FEVER_CELSIUS)
      flags.push({ label: "Fever", detail: `${vitals.temperature} °C` });
  }
  return flags;
}
