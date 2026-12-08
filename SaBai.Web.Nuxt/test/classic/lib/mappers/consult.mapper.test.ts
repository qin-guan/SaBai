import {
  toConsultEditValues,
  toConsultUpdateBody,
  toCreateConsultBody,
  toCreateReferralBody,
  type ConsultDto,
} from "~/classic/lib/mappers/consult.mapper";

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
      referredFor: "Not Referred",
      referralSummary: "",
      referralNotes: "",
      referralRunId: "none",
      orders: [],
    });
  });

  test("loads a referred consult's referral type, summary and notes", () => {
    const referred = {
      ...dto,
      referredFor: "Diagnostic",
      referralSummary: "Chest X-ray",
      referralNotes: "Cough for 3 weeks",
    } as unknown as ConsultDto;
    expect(toConsultEditValues(referred)).toMatchObject({
      referredFor: "Diagnostic",
      referralSummary: "Chest X-ray",
      referralNotes: "Cough for 3 weeks",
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

  test("an update of a referred consult also sends the summary (trimmed) and notes", () => {
    const body = toConsultUpdateBody({
      referredFor: "Diagnostic",
      referralSummary: "  Chest X-ray ",
      referralNotes: "",
      diagnoses: [{ id: "d1", details: "HTN", category: "Cardiovascular" }],
    });
    expect(body.referralSummary).toBe("Chest X-ray");
    expect(body.referralNotes).toBe("");
    expect(body).not.toHaveProperty("referredFor");
  });

  test("an update of a consult that was not referred leaves the referral fields out", () => {
    const body = toConsultUpdateBody({
      referredFor: "Not Referred",
      referralSummary: "stale",
      diagnoses: [{ id: "d1", details: "HTN", category: "Cardiovascular" }],
    });
    expect(body).not.toHaveProperty("referralSummary");
    expect(body).not.toHaveProperty("referralNotes");
  });

  describe("create", () => {
    const base = {
      pastMedicalHistory: "",
      consultation: "Well",
      diagnoses: [{ details: "HTN", category: "Cardiovascular" }],
    };

    test("a consult that is not referred sends no referral fields and opens no referral", () => {
      const values = {
        ...base,
        referredFor: "Not Referred",
        referralSummary: "ignored",
        referralRunId: "run-1",
      };
      expect(toCreateConsultBody(values, "v1")).toEqual({
        visitId: "v1",
        pastMedicalHistory: undefined,
        consultation: "Well",
        treatmentPlan: undefined,
        remarks: undefined,
        referredFor: undefined,
        referralSummary: undefined,
        referralNotes: undefined,
        diagnoses: [{ details: "HTN", category: "Cardiovascular" }],
      });
      expect(toCreateReferralBody(values, "c1")).toBeNull();
    });

    test("a referred consult carries the type, trimmed summary and notes", () => {
      const values = {
        ...base,
        referredFor: "Diagnostic",
        referralSummary: " Chest X-ray ",
        referralNotes: "  ",
        referralRunId: "none",
      };
      expect(toCreateConsultBody(values, "v1")).toMatchObject({
        referredFor: "Diagnostic",
        referralSummary: "Chest X-ray",
        referralNotes: undefined,
      });
    });

    test("the referral body has the chosen run, or none when not scheduled", () => {
      const referred = {
        ...base,
        referredFor: "Acute",
        referralSummary: "Wound",
        referralNotes: "Dress daily",
      };
      expect(
        toCreateReferralBody({ ...referred, referralRunId: "run-1" }, "c1"),
      ).toEqual({
        consultId: "c1",
        referredFor: "Acute",
        referralSummary: "Wound",
        referralNotes: "Dress daily",
        referralRunId: "run-1",
      });
      expect(
        toCreateReferralBody({ ...referred, referralRunId: "none" }, "c1")
          ?.referralRunId,
      ).toBeUndefined();
    });
  });
});
