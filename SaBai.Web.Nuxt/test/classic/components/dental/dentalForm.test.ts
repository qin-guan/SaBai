import { toFormValues, toRequest } from "~/classic/components/dental/dentalForm";
import { referredForText, draftFromReferral } from "~/classic/components/dental/dentalReferrals";
import { mouthPhotoSrc } from "~/classic/components/dental/mouthPhotoSection";

const VISIT_ID = "01930000-0000-7000-8000-000000000007";
const FILE_ID = "01930000-0000-7000-8000-0000000000f1";
const DENTAL_ID = "01930000-0000-7000-8000-000000000001";

describe("dental form mapping", () => {
  it("round-trips answers between the API and the form", () => {
    const values = toFormValues({
      id: DENTAL_ID,
      visitId: VISIT_ID,
      toothache: false,
      previousDentalVisit: "Unknown",
      caries: "NonCavitated",
      diagnoses: ["Caries"],
      fluorideDone: true,
      fluorideDate: "2026-11-02",
      updatedAt: "2026-11-02T00:00:00Z",
    });
    expect(values).not.toHaveProperty("referredFor");
    expect(values).not.toHaveProperty("referralPriority");

    expect(values.toothache).toBe("no");
    expect(values.caries).toBe("NonCavitated");
    expect(values.fluorideDone).toBe("done");
    expect(values.sealantDone).toBe("");

    const body = toRequest({
      ...values,
      chiefComplaint: "  Pain ",
      diagnoses: [{ value: "Caries" }, { value: "  " }],
    });
    expect(body.toothache).toBe(false);
    expect(body.bleedingGums).toBeNull();
    expect(body.previousDentalVisit).toBe("Unknown");
    expect(body.chiefComplaint).toBe("Pain");
    expect(body.fluorideDone).toBe(true);
    expect(body.fluorideDate).toBe("2026-11-02");
    expect(body.plaque).toBeNull();
    expect(body.diagnoses).toEqual(["Caries"]);
    // Referrals are separate records now, not part of the consultation.
    for (const key of [
      "referredFor",
      "referralPriority",
      "referralNotes",
      "recommendedFacility",
    ]) {
      expect(body).not.toHaveProperty(key);
    }
  });
});

describe("dental mouth photo mapping", () => {
  const base = {
    id: DENTAL_ID,
    visitId: VISIT_ID,
    diagnoses: [],
    updatedAt: "2026-11-02T00:00:00Z",
  };

  it("keeps the saved photo when the form is saved again", () => {
    const values = toFormValues({ ...base, imageFileId: FILE_ID });
    expect(values.imageFileId).toBe(FILE_ID);
    expect(toRequest(values).imageFileId).toBe(FILE_ID);
  });

  it("sends null when there is no photo", () => {
    const values = toFormValues(base);
    expect(values.imageFileId).toBe("");
    expect(toRequest(values).imageFileId).toBeNull();
  });

  it("shows the just-taken image until saved, then the file's content URL", () => {
    expect(mouthPhotoSrc("", null)).toBeNull();
    expect(mouthPhotoSrc(FILE_ID, { fileId: FILE_ID, dataUrl: "data:x" })).toBe("data:x");
    expect(mouthPhotoSrc(FILE_ID, null)).toMatch(new RegExp(`/files/${FILE_ID}/content$`));
  });
});

describe("dental referral drafts", () => {
  const draft = { reason: "", otherReason: "", priority: "" as const, notes: "", facility: "" };

  it("sends the typed reason for Other", () => {
    expect(referredForText({ ...draft, reason: "Other", otherReason: " Braces " })).toBe("Braces");
    expect(referredForText({ ...draft, reason: "Other" })).toBe("Other");
    expect(referredForText({ ...draft, reason: "Extraction" })).toBe("Extraction");
  });

  it("shows a referral whose reason is not a preset as Other with its text", () => {
    const referral = { id: "r", referredFor: "Orthodontic assessment" } as Parameters<typeof draftFromReferral>[0];
    expect(draftFromReferral(referral)).toMatchObject({ reason: "Other", otherReason: "Orthodontic assessment", priority: "", notes: "", facility: "" });
  });

  it("keeps the brushing answer as the API sent it, like SaBai.Web (no legacy mapping)", () => {
    const values = toFormValues({ id: DENTAL_ID, visitId: VISIT_ID, brushingFrequency: "Twice" } as Parameters<typeof toFormValues>[0]);
    expect(values.brushingFrequency).toBe("Twice");
    expect(toRequest(values).brushingFrequency).toBe("Twice");
  });
});
