import { clinicalFlags, flagContextFor, flaggedVitalMarks, type FieldFlag, type FlagVitalsField } from "./clinicalFlags";
import { computeBmi, formatBloodPressure } from "./vitals";
import type { SaBaiAPIDomainDiagnosisCategoryKey as DiagnosisCategoryKey } from "@sabai/sdk/types";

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
  /** Flagged by the consult page's clinical flags (`utils/clinicalFlags.ts`) for that visit. */
  abnormal: boolean;
  /** Severity and direction of the flag (H / L), present when `abnormal`. */
  flag?: FieldFlag;
}

/** The patient the flowsheet is for: haemoglobin and growth limits depend on age and sex. */
export interface FlowsheetPatient {
  dateOfBirth: string;
  gender: string;
}

export interface FlowsheetRow {
  key: string;
  label: string;
  /** Compact name for narrow screens, so the measurement column stays slim. */
  shortLabel: string;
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
  return { text: formatBloodPressure(v.systolic, v.diastolic), abnormal: false };
}

/** Rows in display order; `field` is the clinical flag cell whose mark the row's cells carry. */
const ROW_DEFS: {
  key: string;
  label: string;
  shortLabel: string;
  unit: string;
  field?: FlagVitalsField;
  cell: (v: FlowsheetVitals) => FlowsheetCell | null;
}[] = [
  { key: "height", label: "Height", shortLabel: "Ht", unit: "cm", field: "height", cell: (v) => num(v.height) },
  { key: "weight", label: "Weight", shortLabel: "Wt", unit: "kg", field: "weight", cell: (v) => num(v.weight) },
  { key: "bmi", label: "BMI", shortLabel: "BMI", unit: "kg/m²", cell: bmiCell },
  { key: "bloodPressure", label: "Blood pressure", shortLabel: "BP", unit: "mmHg", field: "bloodPressure", cell: bloodPressureCell },
  { key: "heartRate", label: "Heart rate", shortLabel: "HR", unit: "bpm", field: "heartRate", cell: (v) => num(v.heartRate) },
  { key: "temperature", label: "Temperature", shortLabel: "Temp", unit: "°C", field: "temperature", cell: (v) => num(v.temperature) },
  { key: "haemoglobin", label: "Haemoglobin", shortLabel: "Hb", unit: "g/dL", field: "hemocueCount", cell: (v) => num(v.hemocueCount) },
  { key: "glucoseFasting", label: "Fasting glucose", shortLabel: "FBG", unit: "mmol/L", field: "bloodGlucoseFasting", cell: (v) => num(v.bloodGlucoseFasting) },
  { key: "glucoseNonFasting", label: "Non-fasting glucose", shortLabel: "RBG", unit: "mmol/L", field: "bloodGlucoseNonFasting", cell: (v) => num(v.bloodGlucoseNonFasting) },
  { key: "hba1c", label: "HbA1c", shortLabel: "HbA1c", unit: "%", field: "hba1c", cell: (v) => num(v.hba1c) },
];

/** Flags that depend on the patient's age and sex; left out while the patient is unknown. */
const PATIENT_DEPENDENT_FIELDS: readonly FlagVitalsField[] = ["hemocueCount", "height", "weight"];

/**
 * The flag marks of one visit's vitals, by the same rules as the consult
 * page's alert bands and vitals summary. Without the patient, the haemoglobin
 * and growth limits are unknown, so those readings are not marked.
 */
function visitMarks(v: FlowsheetVitals, date: string, patient?: FlowsheetPatient): Partial<Record<FlagVitalsField, FieldFlag>> {
  const context = patient ? flagContextFor(patient, date) : { age: 99, gender: "" };
  const marks = flaggedVitalMarks(clinicalFlags(v, null, context));
  if (!patient) for (const field of PATIENT_DEPENDENT_FIELDS) delete marks[field];
  return marks;
}

/** Newest first, whatever order the API gave them in. */
const byDateDesc = (a: { date: string }, b: { date: string }) =>
  new Date(b.date).getTime() - new Date(a.date).getTime();

/**
 * Turns a patient's visits and vitals into flowsheet columns (visits with a
 * vitals record, newest first) and rows (measurements with a value in at least
 * one column). Vitals carry no date, so they are joined to the visits by id;
 * vitals of an unknown visit are left out. Readings the clinical flags mark
 * carry the flag's severity and direction; pass the patient to mark
 * haemoglobin and child growth, whose limits depend on age and sex.
 */
export function buildVitalsFlowsheet(
  visits: readonly FlowsheetVisit[],
  vitals: readonly FlowsheetVitals[],
  patient?: FlowsheetPatient,
): Flowsheet {
  const vitalsByVisit = new Map<string, FlowsheetVitals>();
  for (const v of vitals) if (!vitalsByVisit.has(v.visitId)) vitalsByVisit.set(v.visitId, v);

  const dated = visits.filter((visit) => vitalsByVisit.has(visit.id)).sort(byDateDesc);
  const columns = dated.map((visit) => ({ visitId: visit.id, date: visit.date, label: formatChartDate(visit.date) }));
  const records = dated.map((visit) => vitalsByVisit.get(visit.id)!);
  const marks = dated.map((visit, i) => visitMarks(records[i]!, visit.date, patient));

  const rows = ROW_DEFS.map((def) => ({
    key: def.key,
    label: def.label,
    shortLabel: def.shortLabel,
    unit: def.unit,
    cells: records.map((record, i) => {
      const cell = def.cell(record);
      const flag = def.field && marks[i]![def.field];
      return cell && flag ? { ...cell, abnormal: true, flag } : cell;
    }),
  })).filter((row) => row.cells.some((cell) => cell !== null));

  return { columns, rows };
}

// ── Chart snapshot ───────────────────────────────────────────────────────

const time = (date: string) => new Date(date).getTime();

/** The part of a consult the chart helpers read (the API's consult response is assignable to it). */
export interface ChartConsult {
  id: string;
  visitId: string;
  date: string;
  pastMedicalHistory: string | null;
  treatmentPlan: string | null;
  referredFor: string | null;
  doctorNickname: string;
  diagnoses: readonly { details: string; category: DiagnosisCategoryKey | null }[];
}

export interface ProblemListEntry {
  /** Null for a diagnosis recorded without a category. */
  category: DiagnosisCategoryKey | null;
  /** As last written, trimmed. */
  details: string;
  /** In how many different visits it was recorded. */
  visitCount: number;
  /** Date of the most recent consult that recorded it. */
  lastRecorded: string;
}

/**
 * The patient's distinct past diagnoses across all visits. The same diagnosis
 * written with different case or spacing in the same category counts once.
 * Newest first; blank details are skipped.
 */
export function problemList(consults: readonly ChartConsult[]): ProblemListEntry[] {
  const entries = new Map<string, ProblemListEntry & { visits: Set<string> }>();
  for (const consult of [...consults].sort((a, b) => time(a.date) - time(b.date))) {
    for (const diagnosis of consult.diagnoses) {
      const details = diagnosis.details.trim();
      if (!details) continue;
      const key = `${diagnosis.category ?? ""}\u0000${details.toLowerCase()}`;
      const entry = entries.get(key) ?? {
        category: diagnosis.category,
        details,
        visitCount: 0,
        lastRecorded: consult.date,
        visits: new Set<string>(),
      };
      entry.visits.add(consult.visitId);
      // Oldest to newest, so the last write wins: the latest spelling and date.
      entry.details = details;
      entry.lastRecorded = consult.date;
      entries.set(key, entry);
    }
  }
  return [...entries.values()]
    .map(({ visits, ...entry }) => ({ ...entry, visitCount: visits.size }))
    .sort((a, b) => time(b.lastRecorded) - time(a.lastRecorded) || a.details.localeCompare(b.details));
}

/** Details longer than this read as a clinical note rather than the name of a diagnosis. */
export const DIAGNOSIS_NOTE_MIN_LENGTH = 80;

/**
 * The lines to show a diagnosis's details as when they are a clinical note
 * (long, or written over several lines; imported records often hold a whole
 * consult write-up there), or null when they are a short diagnosis name.
 * Notes typed as one run with " - " between findings are broken before each
 * dash, which stays at the start of its line; the text itself is unchanged.
 */
export function diagnosisNoteLines(details: string): string[] | null {
  const text = details.trim();
  if (text.length <= DIAGNOSIS_NOTE_MIN_LENGTH && !text.includes("\n")) return null;
  return text
    .split(/\r?\n/)
    .flatMap((line) => line.split(/\s+(?=[-–•]\s)/))
    .map((line) => line.trim())
    .filter((line) => line !== "");
}

export interface PastMedicalHistory {
  text: string;
  /** Date of the consult it was written in. */
  date: string;
  doctorNickname: string;
}

/** The most recent past medical history that is not blank, or null when none was ever written. */
export function latestPastMedicalHistory(consults: readonly ChartConsult[]): PastMedicalHistory | null {
  const latest = [...consults]
    .filter((consult) => (consult.pastMedicalHistory ?? "").trim() !== "")
    .sort((a, b) => time(b.date) - time(a.date))[0];
  return latest
    ? { text: latest.pastMedicalHistory!.trim(), date: latest.date, doctorNickname: latest.doctorNickname }
    : null;
}

/** How many previous diagnoses the consult form's quick-add row shows before "Show all". */
export const PROBLEM_QUICK_ADD_LIMIT = 8;

/** The part of a consult form's diagnosis line the quick-add reads. */
export interface DiagnosisFormLine {
  category: string;
  details: string;
}

/** Whether a diagnosis line has neither a category nor details, i.e. nothing would be lost by filling it. */
const isEmptyLine = (line: DiagnosisFormLine) => line.category === "" && line.details.trim() === "";

/** Whether the form already holds this problem: same category and the same details, ignoring case and surrounding spaces. */
export function problemInForm(
  problem: Pick<ProblemListEntry, "category" | "details">,
  lines: readonly DiagnosisFormLine[],
): boolean {
  const details = problem.details.trim().toLowerCase();
  return lines.some((line) => line.category === (problem.category ?? "") && line.details.trim().toLowerCase() === details);
}

/** Index of the first diagnosis line that is completely empty, or -1 when a new line is needed. */
export function emptyDiagnosisLine(lines: readonly DiagnosisFormLine[]): number {
  return lines.findIndex(isEmptyLine);
}

/** The problems to show in the quick-add row: the most recent `limit` unless `showAll` (the list is already newest first). */
export function quickAddProblems<P>(problems: readonly P[], showAll: boolean, limit = PROBLEM_QUICK_ADD_LIMIT): P[] {
  return showAll ? [...problems] : problems.slice(0, limit);
}

export interface EncounterConsult {
  id: string;
  visitId: string;
  date: string;
  doctorNickname: string;
  diagnoses: { details: string; category: DiagnosisCategoryKey | null }[];
  plan: string | null;
  referredFor: string | null;
}

export interface Encounter<V extends FlowsheetVisit = FlowsheetVisit> {
  visit: V;
  /** Newest first; empty for a visit without a consult. */
  consults: EncounterConsult[];
}

/** One entry per visit, newest first, with that visit's consults (newest first). Consults of unknown visits are left out. */
export function encounters<V extends FlowsheetVisit>(
  visits: readonly V[],
  consults: readonly ChartConsult[],
): Encounter<V>[] {
  return [...visits].sort(byDateDesc).map((visit) => ({
    visit,
    consults: consults
      .filter((consult) => consult.visitId === visit.id)
      .sort(byDateDesc)
      .map((consult) => ({
        id: consult.id,
        visitId: consult.visitId,
        date: consult.date,
        doctorNickname: consult.doctorNickname,
        diagnoses: consult.diagnoses.map(({ details, category }) => ({ details, category })),
        plan: consult.treatmentPlan?.trim() || null,
        referredFor: consult.referredFor?.trim() || null,
      })),
  }));
}

/** The part of a medication order the chart reads. */
export interface ChartOrder {
  id: string;
  consultId: string;
  activeIngredientName: string;
  unitOfMeasurement: string;
  quantity: number;
  status: "PENDING" | "DISPENSED" | "CANCELLED";
  dosageInstructions: string;
  dispensedAt: string | null;
  createdAt: string;
}

export interface MedicationHistoryEntry extends ChartOrder {
  visitId: string;
  /** Date of the visit the order was made at. */
  visitDate: string;
}

/**
 * The patient's medication orders, newest first, each with the date of its
 * visit (orders are listed clinic-wide; the join through the patient's consults
 * keeps only theirs). Cancelled orders are left out unless `includeCancelled`.
 */
export function medicationHistory(
  orders: readonly ChartOrder[],
  consults: readonly Pick<ChartConsult, "id" | "visitId">[],
  visits: readonly FlowsheetVisit[],
  options: { includeCancelled?: boolean } = {},
): MedicationHistoryEntry[] {
  const visitIdByConsult = new Map(consults.map((consult) => [consult.id, consult.visitId]));
  const dateByVisit = new Map(visits.map((visit) => [visit.id, visit.date]));
  const entries: MedicationHistoryEntry[] = [];
  for (const order of orders) {
    const visitId = visitIdByConsult.get(order.consultId);
    if (visitId === undefined) continue;
    if (order.status === "CANCELLED" && !options.includeCancelled) continue;
    // A consult whose visit is not loaded yet still shows the order, dated by when it was made.
    entries.push({ ...order, visitId, visitDate: dateByVisit.get(visitId) ?? order.createdAt });
  }
  // By the visit date shown beside each order (a visit recorded late keeps its place), then by when it was ordered.
  return entries.sort((a, b) => time(b.visitDate) - time(a.visitDate) || time(b.createdAt) - time(a.createdAt));
}

/** The part of a referral list item the chart reads. */
export interface ChartReferral {
  id: string;
  patientId: string;
  referredFor: string;
  referralState: string;
  createdAt: string;
  referralSummary: string | null;
}

/** The patient's referrals out of the clinic-wide list, newest first. */
export function patientReferrals<R extends ChartReferral>(referrals: readonly R[], patientId: string): R[] {
  return referrals.filter((r) => r.patientId === patientId).sort((a, b) => time(b.createdAt) - time(a.createdAt));
}
