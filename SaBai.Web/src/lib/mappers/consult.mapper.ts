import type { DiagnosisCategory } from "@/lib/constants/consults";
import type { SaBaiAPIEndpointsConsultsListByVisitGetResponse } from "@sabai/sdk/types";

export type ConsultDto = SaBaiAPIEndpointsConsultsListByVisitGetResponse;

/** The text fields of the consult form that an edit can change. */
export type ConsultTextValues = {
  pastMedicalHistory?: string;
  consultation?: string;
  treatmentPlan?: string;
  remarks?: string;
};

/** A diagnosis row in the form. `id` is set only for a saved diagnosis. */
export type DiagnosisFormValue = {
  id?: string;
  details: string;
  category: string;
};

export type ConsultUpdateValues = ConsultTextValues & {
  diagnoses: DiagnosisFormValue[];
};

/**
 * DTO to form values for editing. Null text becomes "", a null category
 * becomes "" (the doctor picks one), each diagnosis keeps its id, and a
 * consult without diagnoses gets one blank row. Orders stay empty: they are
 * not editable.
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
 */
export function toConsultUpdateBody(values: ConsultUpdateValues) {
  return {
    pastMedicalHistory: values.pastMedicalHistory ?? "",
    consultation: values.consultation ?? "",
    treatmentPlan: values.treatmentPlan ?? "",
    remarks: values.remarks ?? "",
    diagnoses: values.diagnoses.map((d) => ({
      ...(d.id ? { id: d.id } : {}),
      details: d.details,
      category: d.category as DiagnosisCategory,
    })),
  };
}
