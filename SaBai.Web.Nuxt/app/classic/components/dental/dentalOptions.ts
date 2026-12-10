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
  SaBaiAPIDomainSugarConsumptionKey,
  SaBaiAPIDomainYesNoUnknownKey,
} from "@sabai/sdk/types";

export type Option<T extends string = string> = { label: string; value: T };

export const YES_NO: Option<"yes" | "no">[] = [
  { label: "Yes", value: "yes" },
  { label: "No", value: "no" },
];

export const YES_NO_UNKNOWN: Option<SaBaiAPIDomainYesNoUnknownKey>[] = [
  { label: "Yes", value: "Yes" },
  { label: "No", value: "No" },
  { label: "Unknown", value: "Unknown" },
];

/**
 * How often the patient brushes, per day. The API still accepts the legacy
 * Once/Twice/ThreeOrMore/Occasionally values from old clients and stores them as
 * these, so only the current values are offered.
 */
export type BrushingFrequencyValue = Exclude<
  SaBaiAPIDomainBrushingFrequencyKey,
  "Once" | "Twice" | "ThreeOrMore" | "Occasionally"
>;

export const BRUSHING_FREQUENCY: Option<BrushingFrequencyValue>[] = [
  { label: "More than twice a day", value: "MoreThanTwiceADay" },
  { label: "Twice a day", value: "TwiceADay" },
  { label: "Once a day", value: "OnceADay" },
  { label: "Less than once a day", value: "LessThanOnceADay" },
  { label: "Never", value: "Never" },
];

export const SUGAR_CONSUMPTION: Option<SaBaiAPIDomainSugarConsumptionKey>[] = [
  { label: "Low", value: "Low" },
  { label: "Moderate", value: "Moderate" },
  { label: "High", value: "High" },
];

/**
 * Findings stored as Absent/Present are asked as Yes/No: "Missing teeth: Absent"
 * reads as a double negative, "Missing teeth: No" does not.
 */
const ABSENT_PRESENT: Option<SaBaiAPIDomainAbsentPresentKey>[] = [
  { label: "Yes", value: "Present" },
  { label: "No", value: "Absent" },
];

const FACIAL_SYMMETRY: Option<SaBaiAPIDomainFacialSymmetryKey>[] = [
  { label: "Normal", value: "Normal" },
  { label: "Asymmetrical", value: "Asymmetrical" },
];

const LYMPHADENOPATHY: Option<SaBaiAPIDomainLymphadenopathyKey>[] = [
  { label: "Yes", value: "Present" },
  { label: "No", value: "Absent" },
  { label: "Not assessed", value: "NotAssessed" },
];

const MOUTH_OPENING: Option<SaBaiAPIDomainMouthOpeningKey>[] = [
  { label: "Normal", value: "Normal" },
  { label: "Limited", value: "Limited" },
];

const ORAL_HYGIENE: Option<SaBaiAPIDomainOralHygieneKey>[] = [
  { label: "Good", value: "Good" },
  { label: "Fair", value: "Fair" },
  { label: "Poor", value: "Poor" },
];

const PLAQUE: Option<SaBaiAPIDomainPlaqueLevelKey>[] = [
  { label: "None", value: "None" },
  { label: "Mild", value: "Mild" },
  { label: "Moderate", value: "Moderate" },
  { label: "Heavy", value: "Heavy" },
];

const GINGIVAL_CONDITION: Option<SaBaiAPIDomainGingivalConditionKey>[] = [
  { label: "Healthy", value: "Healthy" },
  { label: "Inflamed", value: "Inflamed" },
  { label: "Bleeding", value: "Bleeding" },
];

const CARIES: Option<SaBaiAPIDomainCariesStatusKey>[] = [
  { label: "None", value: "Absent" },
  { label: "Non-cavitated", value: "NonCavitated" },
  { label: "Cavitated", value: "Cavitated" },
];

const MALOCCLUSION: Option<SaBaiAPIDomainMalocclusionKey>[] = [
  { label: "Not suspected", value: "NotSuspected" },
  { label: "Suspected", value: "Suspected" },
];

/**
 * Common reasons for a dental referral. The API stores the reason as free text, so these
 * are shortcuts: "Other" lets the dentist type their own.
 */
export const REFERRED_FOR = [
  { label: "Restorative", value: "Restorative" },
  { label: "Extraction", value: "Extraction" },
  { label: "Perio", value: "Perio" },
  { label: "Other", value: "Other" },
] as const satisfies readonly Option[];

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
    options: FACIAL_SYMMETRY,
  },
  { name: "facialSwelling", label: "Facial swelling", options: ABSENT_PRESENT },
  {
    name: "lymphadenopathy",
    label: "Lymphadenopathy",
    options: LYMPHADENOPATHY,
  },
  { name: "mouthOpening", label: "Mouth opening", options: MOUTH_OPENING },
] as const;

export const INTRAORAL_EXAM = [
  { name: "oralHygiene", label: "Oral hygiene", options: ORAL_HYGIENE },
  { name: "plaque", label: "Plaque", options: PLAQUE },
  { name: "calculus", label: "Calculus", options: ABSENT_PRESENT },
  {
    name: "gingivalCondition",
    label: "Gingival condition",
    options: GINGIVAL_CONDITION,
  },
  { name: "caries", label: "Caries", options: CARIES },
  { name: "missingTeeth", label: "Missing teeth", options: ABSENT_PRESENT },
  { name: "fracturedTeeth", label: "Fractured teeth", options: ABSENT_PRESENT },
  { name: "mucosalLesions", label: "Mucosal lesions", options: ABSENT_PRESENT },
  { name: "malocclusion", label: "Malocclusion", options: MALOCCLUSION },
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
