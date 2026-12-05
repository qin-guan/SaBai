import {
  toConsultEditValues,
  toConsultUpdateBody,
  type ConsultDto,
} from "@/lib/mappers/consult.mapper";

const dto = {
  id: "c1",
  visitId: "v1",
  date: "2026-01-01T00:00:00Z",
  pastMedicalHistory: "None",
  consultation: null,
  treatmentPlan: null,
  remarks: "Review",
  diagnoses: [{ id: "d1", consultId: "c1", details: "HTN", category: null }],
} as unknown as ConsultDto;

describe("consult mapper", () => {
  test("loads null text as empty and leaves diagnoses and orders out", () => {
    expect(toConsultEditValues(dto)).toEqual({
      pastMedicalHistory: "None",
      consultation: "",
      treatmentPlan: "",
      remarks: "Review",
      diagnoses: [],
      orders: [],
    });
  });

  test("sends every text field, empty when cleared", () => {
    expect(toConsultUpdateBody({ consultation: "x" })).toEqual({
      pastMedicalHistory: "",
      consultation: "x",
      treatmentPlan: "",
      remarks: "",
    });
  });
});
