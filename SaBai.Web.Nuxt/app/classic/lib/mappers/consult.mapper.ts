import type { DiagnosisCategory } from "~/classic/lib/constants/consults";
import { isReferred, NOT_REFERRED } from "~/classic/lib/constants/referralCategories";
import { fromRunOption, NO_RUN } from "~/classic/lib/utils/referralRun";
import type { SaBaiAPIEndpointsConsultsListByVisitGetResponse } from "@sabai/sdk/types";

export type ConsultDto = SaBaiAPIEndpointsConsultsListByVisitGetResponse;

/** The text fields of the consult form that an edit can change. */
export type ConsultTextValues = {
  pastMedicalHistory?: string;
  consultation?: string;
  treatmentPlan?: string;
  remarks?: string;
};

/**
 * The referral block of the consult form. `referredFor` is "Not Referred" when
 * there is no referral; `referralRunId` is a run id or NO_RUN.
 */
export type ConsultReferralValues = {
  referredFor?: string;
  referralSummary?: string;
  referralNotes?: string;
  referralRunId?: string;
};

/** A diagnosis row in the form. `id` is set only for a saved diagnosis. */
export type DiagnosisFormValue = {
  id?: string;
  details: string;
  category: string;
};

export type ConsultUpdateValues = ConsultTextValues &
  ConsultReferralValues & {
    diagnoses: DiagnosisFormValue[];
  };

export type ConsultCreateValues = ConsultTextValues &
  ConsultReferralValues & {
    diagnoses: DiagnosisFormValue[];
  };

/**
 * DTO to form values for editing. Null text becomes "", a null category
 * becomes "" (the doctor picks one), each diagnosis keeps its id, and a
 * consult without diagnoses gets one blank row. Orders stay empty: they are
 * not editable. A consult that was not referred loads as "Not Referred".
 */
export function toConsultEditValues(dto: ConsultDto) {
  const diagnoses: DiagnosisFormValue[] =
    dto.diagnoses.length > 0
      ? dto.diagnoses.map((d) => ({
          id: d.id,
          details: d.details,
          category: d.category ?? "",
        }))
      : [{ details: "", category: "" }];
  return {
    pastMedicalHistory: dto.pastMedicalHistory ?? "",
    consultation: dto.consultation ?? "",
    treatmentPlan: dto.treatmentPlan ?? "",
    remarks: dto.remarks ?? "",
    diagnoses,
    referredFor: dto.referredFor ?? NOT_REFERRED,
    referralSummary: dto.referralSummary ?? "",
    referralNotes: dto.referralNotes ?? "",
    referralRunId: NO_RUN,
    orders: [] as {
      activeIngredientId: string;
      activeIngredientName: string;
      unitOfMeasurement: string;
      quantity: number;
      dosageInstructions: string;
    }[],
  };
}

/**
 * Form values to the PATCH body. The API leaves omitted (null) fields
 * unchanged, so every text field is sent, as "" when cleared. `diagnoses` is
 * the consult's complete list: rows with an id are updated, rows without are
 * added, and saved diagnoses missing from it are removed. Categories have
 * already been checked by the form schema.
 *
 * A consult that was referred also sends its referral summary and notes (""
 * clears them). The referral type is never sent: it can't be changed here.
 */
export function toConsultUpdateBody(values: ConsultUpdateValues) {
  return {
    pastMedicalHistory: values.pastMedicalHistory ?? "",
    consultation: values.consultation ?? "",
    treatmentPlan: values.treatmentPlan ?? "",
    remarks: values.remarks ?? "",
    ...(isReferred(values.referredFor)
      ? {
          referralSummary: values.referralSummary?.trim() ?? "",
          // Blank clears the notes on the consult and its referrals.
          referralNotes: values.referralNotes?.trim() ?? "",
        }
      : {}),
    diagnoses: values.diagnoses.map((d) => ({
      ...(d.id ? { id: d.id } : {}),
      details: d.details,
      category: d.category as DiagnosisCategory,
    })),
  };
}

/**
 * Form values to the create-consult body. Blank optional text is left out, and
 * the referral fields are only sent when the consult is referred. The referral
 * itself (and its run) is created afterwards by `toCreateReferralBody`.
 */
export function toCreateConsultBody(
  values: ConsultCreateValues,
  visitId: string,
) {
  const referred = isReferred(values.referredFor);
  return {
    visitId,
    pastMedicalHistory: values.pastMedicalHistory || undefined,
    consultation: values.consultation || undefined,
    treatmentPlan: values.treatmentPlan || undefined,
    remarks: values.remarks || undefined,
    referredFor: referred ? values.referredFor : undefined,
    referralSummary: referred
      ? values.referralSummary?.trim() || undefined
      : undefined,
    referralNotes: referred
      ? values.referralNotes?.trim() || undefined
      : undefined,
    diagnoses: values.diagnoses.map((d) => ({
      details: d.details,
      category: d.category as DiagnosisCategory,
    })),
  };
}

/**
 * The `POST /referrals` body for a saved consult (just saved by the consult
 * form, or saved earlier and referred from its card), or null when the
 * referral block says not referred. An unscheduled run is left out.
 */
export function toCreateReferralBody(
  values: ConsultReferralValues,
  consultId: string,
) {
  if (!isReferred(values.referredFor)) return null;
  return {
    consultId,
    referredFor: values.referredFor as string,
    referralSummary: values.referralSummary?.trim() || undefined,
    referralNotes: values.referralNotes?.trim() || undefined,
    referralRunId: fromRunOption(values.referralRunId ?? NO_RUN) ?? undefined,
  };
}
