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
 * DTO to form values for editing. Null text becomes "". Diagnoses and orders
 * stay empty: the update endpoint only changes the text fields, so diagnoses
 * are shown read-only next to the form instead.
 */
export function toConsultEditValues(dto: ConsultDto) {
  return {
    pastMedicalHistory: dto.pastMedicalHistory ?? "",
    consultation: dto.consultation ?? "",
    treatmentPlan: dto.treatmentPlan ?? "",
    remarks: dto.remarks ?? "",
    diagnoses: [] as { details: string; category: string }[],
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
 * unchanged, so every text field is sent, as "" when cleared.
 */
export function toConsultUpdateBody(values: ConsultTextValues) {
  return {
    pastMedicalHistory: values.pastMedicalHistory ?? "",
    consultation: values.consultation ?? "",
    treatmentPlan: values.treatmentPlan ?? "",
    remarks: values.remarks ?? "",
  };
}
