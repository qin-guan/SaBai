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
  test("loads null text as empty and keeps each diagnosis id", () => {
    expect(toConsultEditValues(dto)).toEqual({
      pastMedicalHistory: "None",
      consultation: "",
      treatmentPlan: "",
      remarks: "Review",
      diagnoses: [{ id: "d1", details: "HTN", category: "" }],
      orders: [],
    });
  });

  test("gives a consult without diagnoses one blank row", () => {
    const empty = { ...dto, diagnoses: [] } as unknown as ConsultDto;
    expect(toConsultEditValues(empty).diagnoses).toEqual([
      { details: "", category: "" },
    ]);
  });

  test("sends every text field, empty when cleared, and the full diagnosis list", () => {
    expect(
      toConsultUpdateBody({
        consultation: "x",
        diagnoses: [
          { id: "d1", details: "HTN", category: "Cardiovascular" },
          { details: "Cough", category: "Respiratory" },
        ],
      }),
    ).toEqual({
      pastMedicalHistory: "",
      consultation: "x",
      treatmentPlan: "",
      remarks: "",
      diagnoses: [
        { id: "d1", details: "HTN", category: "Cardiovascular" },
        { details: "Cough", category: "Respiratory" },
      ],
    });
  });
});
