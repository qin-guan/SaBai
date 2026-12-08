import { classifyBloodPressure, computeBmi, formatBloodPressure, isFever } from "./vitals";

/*
 * Chart review helpers: pure derivations over a patient's visits, vitals and
 * (later) consults, orders and referrals, kept apart from the Vue Query hooks
 * so they can be unit-tested.
 */

/** Roles the API lets read a patient's vitals (all visits). */
export const VITALS_READ_ROLES: readonly string[] = ["admin", "member", "doctor", "nurse"];
/** Roles the API lets read consults. */
export const CONSULT_READ_ROLES: readonly string[] = ["admin", "member", "doctor"];

export function hasAnyRole(roles: readonly string[] | undefined | null, allowed: readonly string[]): boolean {
  return !!roles?.some((role) => allowed.includes(role));
}

/** "8 Dec 2026": unambiguous for volunteers from any country. */
export function formatChartDate(date: Date | string): string {
  return new Date(date).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
}

// ── Vitals flowsheet ─────────────────────────────────────────────────────

export interface FlowsheetVisit {
  id: string;
  date: string;
}

/** The fields of a vitals record the flowsheet shows. */
export interface FlowsheetVitals {
  visitId: string;
  height: number | null;
  weight: number | null;
  temperature: number | null;
  systolic: number | null;
  diastolic: number | null;
  heartRate: number | null;
  hemocueCount: number | null;
  bloodGlucoseNonFasting: number | null;
  bloodGlucoseFasting: number | null;
  hba1c: number | null;
}

export interface FlowsheetColumn {
  visitId: string;
  /** ISO date of the visit. */
  date: string;
  /** "8 Dec 2026". */
  label: string;
}

export interface FlowsheetCell {
  text: string;
  /** Beyond a threshold in `utils/vitals.ts` (blood pressure category, fever). */
  abnormal: boolean;
}

export interface FlowsheetRow {
  key: string;
  label: string;
  unit: string;
  /** One cell per column, in column order; null when not recorded at that visit. */
  cells: (FlowsheetCell | null)[];
}

export interface Flowsheet {
  /** Visits that have vitals, newest first. */
  columns: FlowsheetColumn[];
  /** Only rows with a value in at least one column. */
  rows: FlowsheetRow[];
}

const num = (value: number | null | undefined): FlowsheetCell | null =>
  value == null || Number.isNaN(value) ? null : { text: String(value), abnormal: false };

function bmiCell(v: FlowsheetVitals): FlowsheetCell | null {
  // computeBmi answers with an explanation when a measurement is missing.
  const bmi = Number(computeBmi(v.height, v.weight));
  return Number.isFinite(bmi) ? { text: bmi.toFixed(1), abnormal: false } : null;
}

function bloodPressureCell(v: FlowsheetVitals): FlowsheetCell | null {
  if (v.systolic == null && v.diastolic == null) return null;
  const abnormal =
    v.systolic != null && v.diastolic != null && classifyBloodPressure(v.systolic, v.diastolic) !== null;
  return { text: formatBloodPressure(v.systolic, v.diastolic), abnormal };
}

function temperatureCell(v: FlowsheetVitals): FlowsheetCell | null {
  const cell = num(v.temperature);
  return cell && { ...cell, abnormal: isFever(v.temperature) };
}

const ROW_DEFS: {
  key: string;
  label: string;
  unit: string;
  cell: (v: FlowsheetVitals) => FlowsheetCell | null;
}[] = [
  { key: "height", label: "Height", unit: "cm", cell: (v) => num(v.height) },
  { key: "weight", label: "Weight", unit: "kg", cell: (v) => num(v.weight) },
  { key: "bmi", label: "BMI", unit: "kg/m²", cell: bmiCell },
  { key: "bloodPressure", label: "Blood pressure", unit: "mmHg", cell: bloodPressureCell },
  { key: "heartRate", label: "Heart rate", unit: "bpm", cell: (v) => num(v.heartRate) },
  { key: "temperature", label: "Temperature", unit: "°C", cell: temperatureCell },
  { key: "haemoglobin", label: "Haemoglobin", unit: "g/dL", cell: (v) => num(v.hemocueCount) },
  { key: "glucoseFasting", label: "Fasting glucose", unit: "mmol/L", cell: (v) => num(v.bloodGlucoseFasting) },
  { key: "glucoseNonFasting", label: "Non-fasting glucose", unit: "mmol/L", cell: (v) => num(v.bloodGlucoseNonFasting) },
  { key: "hba1c", label: "HbA1c", unit: "%", cell: (v) => num(v.hba1c) },
];

/** The newest first, whatever order the API gave them in. */
const byDateDesc = (a: { date: string }, b: { date: string }) =>
  new Date(b.date).getTime() - new Date(a.date).getTime();

/**
 * Turns a patient's visits and vitals into flowsheet columns (visits with a
 * vitals record, newest first) and rows (measurements with a value in at least
 * one column). Vitals carry no date, so they are joined to the visits by id;
 * vitals of an unknown visit are left out.
 */
export function buildVitalsFlowsheet(
  visits: readonly FlowsheetVisit[],
  vitals: readonly FlowsheetVitals[],
): Flowsheet {
  const vitalsByVisit = new Map<string, FlowsheetVitals>();
  for (const v of vitals) if (!vitalsByVisit.has(v.visitId)) vitalsByVisit.set(v.visitId, v);

  const dated = visits.filter((visit) => vitalsByVisit.has(visit.id)).sort(byDateDesc);
  const columns = dated.map((visit) => ({ visitId: visit.id, date: visit.date, label: formatChartDate(visit.date) }));
  const records = dated.map((visit) => vitalsByVisit.get(visit.id)!);

  const rows = ROW_DEFS.map((def) => ({
    key: def.key,
    label: def.label,
    unit: def.unit,
    cells: records.map(def.cell),
  })).filter((row) => row.cells.some((cell) => cell !== null));

  return { columns, rows };
}
