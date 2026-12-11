import { ageInMonths, isBelowP3Months } from "./growthPercentile";
import {
  type BloodPressureStatus,
  classifyBloodPressure,
  FEVER_THRESHOLD_C,
  isFever,
  isTachycardia,
  TACHYCARDIA_THRESHOLD_BPM,
} from "./vitals";

/*
 * Findings the doctor should not miss, gathered from the visit's vitals and
 * child vitals. Only what is recorded can be flagged: there is no jaundice
 * field, so it cannot appear here.
 */

export type FlagSeverity = "critical" | "warning";

/** Which way a flagged reading is off its normal range, as Epic's H / L result flags. */
export type FlagDirection = "high" | "low";

/** How one vitals cell is flagged: its severity and, for a reading, which way it is off. */
export interface FieldFlag {
  severity: FlagSeverity;
  /** Absent for findings that are not a reading off a range (diabetes history, low vision). */
  direction?: FlagDirection;
}

/** Vitals-summary cells a flag can mark (the blood pressure cell shows both readings). */
export type FlagVitalsField =
  | "height"
  | "weight"
  | "bloodPressure"
  | "heartRate"
  | "temperature"
  | "hemocueCount"
  | "bloodGlucoseFasting"
  | "bloodGlucoseNonFasting"
  | "hba1c"
  | "diabetesMellitus";

export interface ClinicalFlag {
  /** Short name shown on the tag. */
  label: string;
  /** Critical findings get the red band, the rest the amber one. */
  severity: FlagSeverity;
  /** Severity per vitals cell the flag points at, so the summary can mark exactly those. */
  fields?: Partial<Record<FlagVitalsField, FlagSeverity>>;
  /**
   * Which way the readings in `fields` are off (every rule flags one way only:
   * high blood pressure, glucose and fever are high; hypotension, haemoglobin
   * and growth are low). Absent for findings that are not a reading.
   */
  direction?: FlagDirection;
  /** Why it was flagged (the reading or note), shown beside the name. */
  detail?: string;
}

export interface FlagVitals {
  height?: number | null;
  weight?: number | null;
  systolic?: number | null;
  diastolic?: number | null;
  heartRate?: number | null;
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

/*
 * Limits at which a finding is critical (red) instead of a warning (amber).
 * For clinician review: anything flagged but not past these stays amber.
 */
export const CRITICAL_THRESHOLDS = {
  /** Hypertensive crisis: systolic at or above, or diastolic at or above (mmHg). */
  hypertensiveCrisis: { systolic: 180, diastolic: 120 },
  /** Hypotension is critical on systolic at or below this (mmHg); a low diastolic alone is a warning. */
  hypotensionSystolic: 90,
  /** Any fasting or non-fasting glucose reading at or above this (mmol/L). */
  glucose: 16.7,
  /** WHO severe anaemia: haemoglobin below this (g/dL), under 5 years and 5 or older. */
  severeAnaemia: { under5: 7, from5: 8 },
  /** Fever at or above this (°C). */
  fever: 39.0,
} as const;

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

/** Age in whole years at the visit (the anaemia limits depend on it). */
export function ageAtVisit(dateOfBirth: string | Date, visitDate: string | Date): number {
  const ms = new Date(visitDate).getTime() - new Date(dateOfBirth).getTime();
  return Math.floor(ms / (365.25 * 24 * 60 * 60 * 1000));
}

/** Flag context for a patient at a visit; shared by the alert band and the vitals summary. */
export function flagContextFor(patient: { dateOfBirth: string; gender: string }, visitDate: string | Date): FlagContext {
  return {
    age: ageAtVisit(patient.dateOfBirth, visitDate),
    gender: patient.gender,
    ageMonths: ageInMonths(patient.dateOfBirth, visitDate),
  };
}

/**
 * Vitals cells to mark, with the worst severity among the flags that point at
 * each and the direction of that flag.
 */
export function flaggedVitalMarks(flags: ClinicalFlag[]): Partial<Record<FlagVitalsField, FieldFlag>> {
  const marked: Partial<Record<FlagVitalsField, FieldFlag>> = {};
  for (const flag of flags) {
    for (const [field, severity] of Object.entries(flag.fields ?? {}) as [FlagVitalsField, FlagSeverity][]) {
      if (marked[field]?.severity === "critical") continue;
      marked[field] = flag.direction ? { severity, direction: flag.direction } : { severity };
    }
  }
  return marked;
}

/** Vitals cells to mark, with the worst severity among the flags that point at each. */
export function flaggedVitalFields(flags: ClinicalFlag[]): Partial<Record<FlagVitalsField, FlagSeverity>> {
  const marks = flaggedVitalMarks(flags);
  return Object.fromEntries(Object.entries(marks).map(([field, mark]) => [field, mark!.severity]));
}

/*
 * Result flag notation (README "Status and flags"), after Epic: "H" / "L" for
 * a reading above / below its range, doubled ("HH" / "LL") when critical.
 * A finding with no direction (diabetes history, low vision) is "!", or "!!"
 * when critical. Screen readers hear the words instead of the letters.
 */
export function flagMarkCode({ severity, direction }: FieldFlag): string {
  const letter = direction === "high" ? "H" : direction === "low" ? "L" : "!";
  return severity === "critical" ? letter + letter : letter;
}

/** The mark in words: "high", "critically low", "abnormal", "critically abnormal". */
export function flagMarkSpoken({ severity, direction }: FieldFlag): string {
  const word = direction ?? "abnormal";
  return severity === "critical" ? `critically ${word}` : word;
}

/** What each blood pressure category is called on flags, notes and tags (one name everywhere). */
export const BLOOD_PRESSURE_FLAG_LABELS: Record<NonNullable<BloodPressureStatus>, string> = {
  HTN: "High blood pressure",
  "Pre-HTN": "Raised blood pressure",
  Hypotension: "Hypotension",
};

export function clinicalFlags(
  vitals: FlagVitals | null | undefined,
  child: FlagChildVitals | null | undefined,
  context: FlagContext,
): ClinicalFlag[] {
  const flags: ClinicalFlag[] = [];

  if (child?.pallor === true) flags.push({ label: "Pallor", severity: "warning" });
  if (hasScoliosis(child?.scoliosis)) flags.push({ label: "Scoliosis", severity: "warning", detail: child!.scoliosis!.trim() });

  if (vitals) {
    const { systolic, diastolic } = vitals;
    if (systolic != null && diastolic != null) {
      const status = classifyBloodPressure(systolic, diastolic);
      if (status) {
        const label = BLOOD_PRESSURE_FLAG_LABELS[status];
        const direction: FlagDirection = status === "Hypotension" ? "low" : "high";
        const { hypertensiveCrisis, hypotensionSystolic } = CRITICAL_THRESHOLDS;
        const critical =
          status === "Hypotension"
            ? systolic <= hypotensionSystolic
            : systolic >= hypertensiveCrisis.systolic || diastolic >= hypertensiveCrisis.diastolic;
        const severity: FlagSeverity = critical ? "critical" : "warning";
        flags.push({ label, severity, fields: { bloodPressure: severity }, direction, detail: `${systolic}/${diastolic} mmHg` });
      }
    }

    const glucose: string[] = [];
    const glucoseFields: Partial<Record<FlagVitalsField, FlagSeverity>> = {};
    const glucoseSeverity = (reading: number): FlagSeverity => (reading >= CRITICAL_THRESHOLDS.glucose ? "critical" : "warning");
    if (vitals.bloodGlucoseFasting != null && vitals.bloodGlucoseFasting >= DIABETES_THRESHOLDS.fasting) {
      glucose.push(`fasting glucose ${vitals.bloodGlucoseFasting} mmol/L`);
      glucoseFields.bloodGlucoseFasting = glucoseSeverity(vitals.bloodGlucoseFasting);
    }
    if (vitals.bloodGlucoseNonFasting != null && vitals.bloodGlucoseNonFasting >= DIABETES_THRESHOLDS.nonFasting) {
      glucose.push(`non-fasting glucose ${vitals.bloodGlucoseNonFasting} mmol/L`);
      glucoseFields.bloodGlucoseNonFasting = glucoseSeverity(vitals.bloodGlucoseNonFasting);
    }
    if (vitals.hba1c != null && vitals.hba1c >= DIABETES_THRESHOLDS.hba1c) {
      glucose.push(`HbA1c ${vitals.hba1c}%`);
      glucoseFields.hba1c = "warning";
    }
    if (vitals.diabetesMellitus === true)
      flags.push({ label: "Diabetes", severity: "warning", fields: { diabetesMellitus: "warning" }, detail: "known history" });
    if (glucose.length) {
      // Only a glucose reading can make this critical; HbA1c alone stays a warning.
      const critical = Object.values(glucoseFields).includes("critical");
      flags.push({ label: "High blood glucose", severity: critical ? "critical" : "warning", fields: glucoseFields, direction: "high", detail: glucose.join(", ") });
    }

    const hbLimit = lowHemoglobinLimit(context);
    if (vitals.hemocueCount != null && vitals.hemocueCount < hbLimit) {
      const severeLimit = context.age < 5 ? CRITICAL_THRESHOLDS.severeAnaemia.under5 : CRITICAL_THRESHOLDS.severeAnaemia.from5;
      const severity: FlagSeverity = vitals.hemocueCount < severeLimit ? "critical" : "warning";
      flags.push({ label: "Low haemoglobin", severity, fields: { hemocueCount: severity }, direction: "low", detail: `${vitals.hemocueCount} g/dL (below ${hbLimit})` });
    }
    if (isFever(vitals.temperature)) {
      const severity: FlagSeverity = vitals.temperature! >= CRITICAL_THRESHOLDS.fever ? "critical" : "warning";
      flags.push({ label: "Fever", severity, fields: { temperature: severity }, direction: "high", detail: `${vitals.temperature} °C (above ${FEVER_THRESHOLD_C})` });
    }
    if (isTachycardia(vitals.heartRate)) {
      flags.push({
        label: "Tachycardia",
        severity: "warning",
        fields: { heartRate: "warning" },
        direction: "high",
        detail: `${vitals.heartRate} bpm (above ${TACHYCARDIA_THRESHOLD_BPM})`,
      });
    }

    // CDC 2000 3rd percentile for age and sex (children and teens only; sex is male or female on the chart).
    if (context.ageMonths !== undefined) {
      const sex = context.gender === "female" ? "female" : "male";
      if (isBelowP3Months("height", sex, context.ageMonths, vitals.height))
        flags.push({ label: "Low height", severity: "warning", fields: { height: "warning" }, direction: "low", detail: `${vitals.height} cm, below CDC 3rd percentile` });
      if (isBelowP3Months("weight", sex, context.ageMonths, vitals.weight))
        flags.push({ label: "Low weight", severity: "warning", fields: { weight: "warning" }, direction: "low", detail: `${vitals.weight} kg, below CDC 3rd percentile` });
    }
  }
  return flags;
}
