import type {
  SaBaiAPIEndpointsPatientsGetResponse,
  SaBaiAPIEndpointsPatientsUpdatePatchRequest,
} from "@sabai/sdk/types";
import {
  ALL_PUBERTY_ITEMS,
  PUBERTY_ITEMS_BY_GENDER,
  type Gender,
  type PubertyAgeField,
  type PubertyFlag,
} from "~/classic/lib/constants/puberty";
import { formatScoliosisFlag } from "~/classic/lib/utils/vitals";

/** The registration fields of the edit patient form. */
export type RegistrationFormValues = {
  registrationRemarks: string;
  /** "abnormal" (Yes), "normal" (No) or "" when unanswered. */
  scoliosis: string;
  pallor: boolean | null;
} & Record<PubertyFlag, boolean | null> &
  // Ages are strings: number inputs hold text until they are mapped.
  Record<PubertyAgeField, string>;

type PatientRegistration = Pick<
  SaBaiAPIEndpointsPatientsGetResponse,
  "registrationRemarks" | "scoliosis" | "pallor" | PubertyFlag | PubertyAgeField
>;

/**
 * Prefills the form from `GET /patients/{id}`. The API holds scoliosis as free
 * text, so it is shown as Yes/No the way the consult flags read it.
 */
export function toRegistrationFormValues(
  patient: PatientRegistration,
): RegistrationFormValues {
  const scoliosis = formatScoliosisFlag(patient.scoliosis);
  const values = {
    registrationRemarks: patient.registrationRemarks ?? "",
    scoliosis:
      scoliosis === "Yes" ? "abnormal" : scoliosis === "No" ? "normal" : "",
    pallor: patient.pallor ?? null,
  } as RegistrationFormValues;
  for (const { flag, age } of ALL_PUBERTY_ITEMS) {
    values[flag] = patient[flag] ?? null;
    values[age] = patient[age] == null ? "" : String(patient[age]);
  }
  return values;
}

/** Nothing answered: the registration form's defaults, and the baseline a new patient's answers are sent against. */
export function blankRegistrationFormValues(): RegistrationFormValues {
  const values = {
    registrationRemarks: "",
    scoliosis: "",
    pallor: null,
  } as RegistrationFormValues;
  for (const { flag, age } of ALL_PUBERTY_ITEMS) {
    values[flag] = null;
    values[age] = "";
  }
  return values;
}

type Patch = SaBaiAPIEndpointsPatientsUpdatePatchRequest;

/**
 * The registration part of the PATCH body: only what differs from `initial`.
 * They are stored on the patient's earliest visit, so a patient without a visit
 * answers 409 as soon as any is sent; leaving them out keeps demographic edits
 * working for that patient. Scoliosis, pallor and puberty are only offered for
 * a patient aged 18 or under and only the milestones of `gender` are sent (the API
 * rejects the other gender's); a milestone goes with its age as a unit.
 */
export function toRegistrationPatch(
  values: RegistrationFormValues,
  initial: RegistrationFormValues,
  { gender, pediatric }: { gender: Gender; pediatric: boolean },
): Patch {
  const patch: Patch = {};
  if (
    values.registrationRemarks.trim() !== initial.registrationRemarks.trim()
  ) {
    // Blank clears the remarks.
    patch.registrationRemarks = values.registrationRemarks.trim();
  }
  if (!pediatric) return patch;

  if (values.scoliosis !== initial.scoliosis && values.scoliosis) {
    patch.scoliosis = values.scoliosis;
  }
  if (values.pallor !== initial.pallor && values.pallor !== null) {
    patch.pallor = values.pallor;
  }
  for (const { flag, age } of PUBERTY_ITEMS_BY_GENDER[gender]) {
    if (values[flag] === initial[flag] && values[age] === initial[age])
      continue;
    if (values[flag] === null) continue;
    patch[flag] = values[flag];
    const years = Number(values[age]);
    // An age needs its milestone to be true.
    patch[age] =
      values[flag] === true &&
      values[age].trim() !== "" &&
      Number.isFinite(years)
        ? years
        : null;
  }
  return patch;
}
