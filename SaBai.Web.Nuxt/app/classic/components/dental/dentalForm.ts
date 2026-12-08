import type {
  SaBaiAPIEndpointsDentalDentalConsultResponse,
  SaBaiAPIEndpointsDentalUpsertByVisitPutRequest,
} from "@sabai/sdk/types";
import {
  currentBrushingFrequency,
  EXTRAORAL_EXAM,
  HISTORY_YES_NO,
  HISTORY_YES_NO_UNKNOWN,
  INTRAORAL_EXAM,
  TREATMENTS,
} from "./dentalOptions";

type TreatmentKey = (typeof TREATMENTS)[number]["key"];
type YesNoName = (typeof HISTORY_YES_NO)[number]["name"];
type ChoiceName =
  | (typeof HISTORY_YES_NO_UNKNOWN)[number]["name"]
  | (typeof EXTRAORAL_EXAM)[number]["name"]
  | (typeof INTRAORAL_EXAM)[number]["name"]
  | "brushingFrequency"
  | "sugarConsumption";
type TextName = "otherDentalHistory" | "chiefComplaint" | "remarks";

/**
 * Every answer is held as a string so chips, selects and inputs share one shape;
 * "" means unanswered and is sent to the API as null.
 */
export type DentalFormValues = Record<
  YesNoName | ChoiceName | TextName,
  string
> &
  Record<
    `${TreatmentKey}${"Done" | "Date" | "Operator" | "ToothNumbers"}`,
    string
  > & {
    diagnoses: { value: string }[];
    /** Id of the mouth photo's file; "" when there is none. */
    imageFileId: string;
  };

type Request = SaBaiAPIEndpointsDentalUpsertByVisitPutRequest;
type Response = SaBaiAPIEndpointsDentalDentalConsultResponse;

const YES_NO_NAMES = HISTORY_YES_NO.map((q) => q.name);
const CHOICE_NAMES: ChoiceName[] = [
  ...HISTORY_YES_NO_UNKNOWN.map((q) => q.name),
  ...EXTRAORAL_EXAM.map((q) => q.name),
  ...INTRAORAL_EXAM.map((q) => q.name),
  "brushingFrequency",
  "sugarConsumption",
];
const TEXT_NAMES: TextName[] = [
  "otherDentalHistory",
  "chiefComplaint",
  "remarks",
];

const fromBool = (
  value: boolean | null | undefined,
  yes: string,
  no: string,
) => (value === true ? yes : value === false ? no : "");

const toBool = (value: string, yes: string) =>
  value === "" ? null : value === yes;

export function toFormValues(data?: Response | null): DentalFormValues {
  const record = (data ?? {}) as Record<string, unknown>;
  const values: Record<string, unknown> = {};
  for (const name of YES_NO_NAMES) {
    values[name] = fromBool(record[name] as boolean | null, "yes", "no");
  }
  for (const name of [...CHOICE_NAMES, ...TEXT_NAMES]) {
    values[name] = (record[name] as string | null | undefined) ?? "";
  }
  values.brushingFrequency = currentBrushingFrequency(values.brushingFrequency);
  for (const { key } of TREATMENTS) {
    values[`${key}Done`] = fromBool(
      record[`${key}Done`] as boolean | null,
      "done",
      "notDone",
    );
    for (const field of ["Date", "Operator", "ToothNumbers"]) {
      values[`${key}${field}`] =
        (record[`${key}${field}`] as string | null | undefined) ?? "";
    }
  }
  values.diagnoses = ((data?.diagnoses as string[] | undefined) ?? []).map(
    (value) => ({ value }),
  );
  values.imageFileId = data?.imageFileId ?? "";
  return values as DentalFormValues;
}

export function toRequest(values: DentalFormValues): Request {
  const body: Record<string, unknown> = {};
  for (const name of YES_NO_NAMES) {
    body[name] = toBool(values[name], "yes");
  }
  for (const name of [...CHOICE_NAMES, ...TEXT_NAMES]) {
    body[name] = values[name].trim() || null;
  }
  body.brushingFrequency =
    currentBrushingFrequency(values.brushingFrequency) || null;
  for (const { key } of TREATMENTS) {
    body[`${key}Done`] = toBool(values[`${key}Done`], "done");
    for (const field of ["Date", "Operator", "ToothNumbers"] as const) {
      body[`${key}${field}`] = values[`${key}${field}`].trim() || null;
    }
  }
  body.diagnoses = values.diagnoses
    .map((d) => d.value.trim())
    .filter((d) => d.length > 0);
  // The PUT replaces the whole record, so an omitted photo would be cleared.
  body.imageFileId = values.imageFileId || null;
  return body as Request;
}

export const SECTIONS = [
  { id: "dental-history", title: "Dental History", tab: "Dental History" },
  { id: "chief-complaint", title: "Chief Complaint", tab: null },
  { id: "mouth-photo", title: "Mouth Photo", tab: null },
  { id: "attachments", title: "Attachments", tab: null },
  {
    id: "clinical-examination",
    title: "Clinical Examination",
    tab: "Clinical Examination",
  },
  { id: "dental-diagnosis", title: "Dental Diagnosis", tab: "Diagnosis" },
  {
    id: "treatment-provided",
    title: "Treatment Provided",
    tab: "Treatment Provided",
  },
  { id: "referral", title: "Referrals", tab: "Referrals" },
  { id: "remarks", title: "Remarks", tab: "Remarks" },
] as const;

export const inputClass =
  "w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-200";
