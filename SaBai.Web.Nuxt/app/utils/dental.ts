import type {
  SaBaiAPIEndpointsDentalDentalConsultResponse,
  SaBaiAPIEndpointsDentalUpsertByVisitPutRequest,
} from "@sabai/sdk/types";
import type {
  SaBaiAPIDomainAbsentPresentKey,
  SaBaiAPIDomainBrushingFrequencyKey,
  SaBaiAPIDomainCariesStatusKey,
  SaBaiAPIDomainFacialSymmetryKey,
  SaBaiAPIDomainGingivalConditionKey,
  SaBaiAPIDomainLymphadenopathyKey,
  SaBaiAPIDomainMalocclusionKey,
  SaBaiAPIDomainMouthOpeningKey,
  SaBaiAPIDomainOralHygieneKey,
  SaBaiAPIDomainPlaqueLevelKey,
  SaBaiAPIDomainReferralPriorityKey,
  SaBaiAPIDomainSugarConsumptionKey,
  SaBaiAPIDomainYesNoUnknownKey,
} from "@sabai/sdk/types";

import type { Option } from "./options";

export const YES_NO: Option<"yes" | "no">[] = [
  { label: "Yes", value: "yes" },
  { label: "No", value: "no" },
];

export const YES_NO_UNKNOWN: Option<SaBaiAPIDomainYesNoUnknownKey>[] = [
  { label: "Yes", value: "Yes" },
  { label: "No", value: "No" },
  { label: "Unknown", value: "Unknown" },
];

export const BRUSHING_FREQUENCY: Option<SaBaiAPIDomainBrushingFrequencyKey>[] =
  [
    { label: "More than twice a day", value: "MoreThanTwiceADay" },
    { label: "Twice a day", value: "TwiceADay" },
    { label: "Once a day", value: "OnceADay" },
    { label: "Less than once a day", value: "LessThanOnceADay" },
    { label: "Never", value: "Never" },
  ];

/** The question as asked: how often the patient brushes, per day. */
export const BRUSHING_FREQUENCY_LABEL = "How often does the patient brush? (per day)";

/**
 * Brushing answers saved before the per-day options (still cached offline, or in a
 * draft) as today's option: the same mapping the API applies when it stores them.
 * Unknown values pass through unchanged so nothing is lost or thrown.
 */
const LEGACY_BRUSHING: Record<string, SaBaiAPIDomainBrushingFrequencyKey> = {
  ThreeOrMore: "MoreThanTwiceADay",
  Twice: "TwiceADay",
  Once: "OnceADay",
  Occasionally: "LessThanOnceADay",
};

export function currentBrushingFrequency(value: unknown): string {
  if (typeof value !== "string") return "";
  return LEGACY_BRUSHING[value] ?? value;
}

export const SUGAR_CONSUMPTION: Option<SaBaiAPIDomainSugarConsumptionKey>[] = [
  { label: "Low", value: "Low" },
  { label: "Moderate", value: "Moderate" },
  { label: "High", value: "High" },
];

/**
 * Findings stored as Absent/Present are asked as Yes/No: "Missing teeth: Absent"
 * reads as a double negative, "Missing teeth: No" does not.
 */
export const DENTAL_ABSENT_PRESENT: Option<SaBaiAPIDomainAbsentPresentKey>[] = [
  { label: "Yes", value: "Present" },
  { label: "No", value: "Absent" },
];

export const DENTAL_FACIAL_SYMMETRY: Option<SaBaiAPIDomainFacialSymmetryKey>[] = [
  { label: "Normal", value: "Normal" },
  { label: "Asymmetrical", value: "Asymmetrical" },
];

export const DENTAL_LYMPHADENOPATHY: Option<SaBaiAPIDomainLymphadenopathyKey>[] = [
  { label: "Yes", value: "Present" },
  { label: "No", value: "Absent" },
  { label: "Not assessed", value: "NotAssessed" },
];

export const DENTAL_MOUTH_OPENING: Option<SaBaiAPIDomainMouthOpeningKey>[] = [
  { label: "Normal", value: "Normal" },
  { label: "Limited", value: "Limited" },
];

export const DENTAL_ORAL_HYGIENE: Option<SaBaiAPIDomainOralHygieneKey>[] = [
  { label: "Good", value: "Good" },
  { label: "Fair", value: "Fair" },
  { label: "Poor", value: "Poor" },
];

export const DENTAL_PLAQUE: Option<SaBaiAPIDomainPlaqueLevelKey>[] = [
  { label: "None", value: "None" },
  { label: "Mild", value: "Mild" },
  { label: "Moderate", value: "Moderate" },
  { label: "Heavy", value: "Heavy" },
];

export const DENTAL_GINGIVAL_CONDITION: Option<SaBaiAPIDomainGingivalConditionKey>[] = [
  { label: "Healthy", value: "Healthy" },
  { label: "Inflamed", value: "Inflamed" },
  { label: "Bleeding", value: "Bleeding" },
];

export const DENTAL_CARIES: Option<SaBaiAPIDomainCariesStatusKey>[] = [
  { label: "None", value: "Absent" },
  { label: "Non-cavitated", value: "NonCavitated" },
  { label: "Cavitated", value: "Cavitated" },
];

export const DENTAL_MALOCCLUSION: Option<SaBaiAPIDomainMalocclusionKey>[] = [
  { label: "Not suspected", value: "NotSuspected" },
  { label: "Suspected", value: "Suspected" },
];

/**
 * What a dental referral is for. The API stores the text as typed; these are the
 * labels the sync to upstream recognises (upstream's "not referred" is the absence
 * of a referral now).
 */
export const REFERRED_FOR: Option<string>[] = [
  { label: "Restorative", value: "Restorative" },
  { label: "Extraction", value: "Extraction" },
  { label: "Perio", value: "Perio" },
  { label: "Other", value: "Other" },
];

export const REFERRAL_PRIORITY: Option<SaBaiAPIDomainReferralPriorityKey>[] = [
  { label: "Urgent", value: "Urgent" },
  { label: "Early", value: "Early" },
  { label: "Routine", value: "Routine" },
];

/** Dental history questions answered with Yes / No / Unknown. */
export const HISTORY_YES_NO_UNKNOWN = [
  { name: "previousDentalVisit", label: "Previous dental visit" },
  { name: "previousDentalTreatment", label: "Previous dental treatment" },
  { name: "fluorideToothpaste", label: "Fluoride toothpaste" },
] as const;

/** Dental history questions answered with Yes / No. */
export const HISTORY_YES_NO = [
  { name: "toothache", label: "Toothache" },
  { name: "extraction", label: "Extraction" },
  { name: "dentalTrauma", label: "Dental trauma" },
  { name: "currentToothache", label: "Current toothache" },
  { name: "toothSensitivity", label: "Tooth sensitivity" },
  { name: "bleedingGums", label: "Bleeding gums" },
] as const;

export const EXTRAORAL_EXAM = [
  {
    name: "facialSymmetry",
    label: "Facial symmetry",
    options: DENTAL_FACIAL_SYMMETRY,
  },
  { name: "facialSwelling", label: "Facial swelling", options: DENTAL_ABSENT_PRESENT },
  {
    name: "lymphadenopathy",
    label: "Lymphadenopathy",
    options: DENTAL_LYMPHADENOPATHY,
  },
  { name: "mouthOpening", label: "Mouth opening", options: DENTAL_MOUTH_OPENING },
] as const;

export const INTRAORAL_EXAM = [
  { name: "oralHygiene", label: "Oral hygiene", options: DENTAL_ORAL_HYGIENE },
  { name: "plaque", label: "Plaque", options: DENTAL_PLAQUE },
  { name: "calculus", label: "Calculus", options: DENTAL_ABSENT_PRESENT },
  {
    name: "gingivalCondition",
    label: "Gingival condition",
    options: DENTAL_GINGIVAL_CONDITION,
  },
  { name: "caries", label: "Caries", options: DENTAL_CARIES },
  { name: "missingTeeth", label: "Missing teeth", options: DENTAL_ABSENT_PRESENT },
  { name: "fracturedTeeth", label: "Fractured teeth", options: DENTAL_ABSENT_PRESENT },
  { name: "mucosalLesions", label: "Mucosal lesions", options: DENTAL_ABSENT_PRESENT },
  { name: "malocclusion", label: "Malocclusion", options: DENTAL_MALOCCLUSION },
] as const;

export const TREATMENTS = [
  { key: "fluoride", label: "Fluoride" },
  { key: "sealant", label: "Sealant" },
  { key: "sdf", label: "SDF" },
  { key: "scaling", label: "Scaling" },
] as const;

export const TREATMENT_STATUS: Option<"done" | "notDone">[] = [
  { label: "Done", value: "done" },
  { label: "Not done", value: "notDone" },
];

// ---------------------------------------------------------------------------
// Form values <-> API mapping (identical semantics to SaBai.Web's DentalForm)
// ---------------------------------------------------------------------------


export type TreatmentKey = (typeof TREATMENTS)[number]["key"];
export type YesNoName = (typeof HISTORY_YES_NO)[number]["name"];
export type ChoiceName =
  | (typeof HISTORY_YES_NO_UNKNOWN)[number]["name"]
  | (typeof EXTRAORAL_EXAM)[number]["name"]
  | (typeof INTRAORAL_EXAM)[number]["name"]
  | "brushingFrequency"
  | "sugarConsumption";
export type TextName =
  | "otherDentalHistory"
  | "chiefComplaint"
  | "remarks";

/**
 * Every answer is held as a string so chips, selects and inputs share one shape;
 * "" means unanswered and is sent to the API as null.
 */
export type DentalFormValues = Record<YesNoName | ChoiceName | TextName, string> &
  Record<`${TreatmentKey}${"Done" | "Date" | "Operator" | "ToothNumbers"}`, string> & {
    diagnoses: { value: string }[];
    /** The mouth photo's file id ("" = none). Old drafts do not have it. */
    imageFileId?: string;
  };

type DentalRequest = SaBaiAPIEndpointsDentalUpsertByVisitPutRequest;
export type DentalResponse = SaBaiAPIEndpointsDentalDentalConsultResponse;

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

const fromBool = (value: boolean | null | undefined, yes: string, no: string) =>
  value === true ? yes : value === false ? no : "";

const toBool = (value: string, yes: string) => (value === "" ? null : value === yes);

export function toDentalFormValues(data?: DentalResponse | null): DentalFormValues {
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
    values[`${key}Done`] = fromBool(record[`${key}Done`] as boolean | null, "done", "notDone");
    for (const field of ["Date", "Operator", "ToothNumbers"]) {
      values[`${key}${field}`] = (record[`${key}${field}`] as string | null | undefined) ?? "";
    }
  }
  values.imageFileId = data?.imageFileId ?? "";
  values.diagnoses = ((data?.diagnoses as string[] | undefined) ?? []).map((value) => ({ value }));
  return values as DentalFormValues;
}

/**
 * Referral fields the dental consult used to carry. Dental referrals are ordinary
 * referrals now, so form drafts and queued saves that still have these fields drop them.
 */
export const REMOVED_DENTAL_FIELDS = [
  "referredFor",
  "referralPriority",
  "referralNotes",
  "recommendedFacility",
] as const;

/** Removes the fields `REMOVED_DENTAL_FIELDS` names from an object (copy; null/undefined pass through). */
export function withoutRemovedDentalFields<T extends object>(fields: T): T {
  const copy = { ...fields } as Record<string, unknown>;
  for (const name of REMOVED_DENTAL_FIELDS) delete copy[name];
  return copy as T;
}

/**
 * A stored form draft as the form's current shape: unknown fields (the removed
 * referral ones) are dropped and anything missing takes its empty value.
 */
export function normalizeDentalDraft(draft: Partial<DentalFormValues>): DentalFormValues {
  const base = toDentalFormValues(null);
  const out: Record<string, unknown> = {};
  for (const key of Object.keys(base)) {
    const value = (draft as Record<string, unknown>)[key];
    out[key] = value === undefined || value === null ? (base as Record<string, unknown>)[key] : value;
  }
  out.brushingFrequency = currentBrushingFrequency(out.brushingFrequency);
  return out as DentalFormValues;
}

export function toDentalRequest(values: DentalFormValues): DentalRequest {
  const body: Record<string, unknown> = {};
  for (const name of YES_NO_NAMES) {
    body[name] = toBool(values[name], "yes");
  }
  for (const name of [...CHOICE_NAMES, ...TEXT_NAMES]) {
    body[name] = values[name].trim() || null;
  }
  body.brushingFrequency = currentBrushingFrequency(values.brushingFrequency) || null;
  for (const { key } of TREATMENTS) {
    body[`${key}Done`] = toBool(values[`${key}Done`], "done");
    for (const field of ["Date", "Operator", "ToothNumbers"] as const) {
      body[`${key}${field}`] = values[`${key}${field}`].trim() || null;
    }
  }
  // The PUT replaces the whole record: the photo's id is always sent back, or the API would clear it.
  body.imageFileId = values.imageFileId?.trim() || null;
  body.diagnoses = values.diagnoses.map((d) => d.value.trim()).filter((d) => d.length > 0);
  return body as DentalRequest;
}
