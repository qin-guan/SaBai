import { describe, expect, it } from "vitest";
import { BRUSHING_FREQUENCY, currentBrushingFrequency, normalizeDentalDraft, toDentalFormValues, toDentalRequest, withoutRemovedDentalFields } from "~/utils/dental";
import type { DentalResponse } from "~/utils/dental";

describe("dental form mapping", () => {
  it("maps an empty record to an all-unanswered form", () => {
    const values = toDentalFormValues(null);
    expect(values.toothache).toBe("");
    expect(values.previousDentalVisit).toBe("");
    expect(values.fluorideDone).toBe("");
    expect(values.diagnoses).toEqual([]);
  });

  it("round-trips booleans, choices, text and diagnoses", () => {
    const saved = {
      toothache: true,
      extraction: false,
      previousDentalVisit: "Yes",
      chiefComplaint: "Pain lower left",
      fluorideDone: true,
      fluorideDate: "2026-11-06",
      sealantDone: false,
      diagnoses: ["Caries 36", "Gingivitis"],
    } as unknown as DentalResponse;

    const values = toDentalFormValues(saved);
    expect(values.toothache).toBe("yes");
    expect(values.extraction).toBe("no");
    expect(values.fluorideDone).toBe("done");
    expect(values.sealantDone).toBe("notDone");

    const body = toDentalRequest(values) as Record<string, unknown>;
    expect(body.toothache).toBe(true);
    expect(body.extraction).toBe(false);
    expect(body.bleedingGums).toBeNull();
    expect(body.previousDentalVisit).toBe("Yes");
    expect(body.chiefComplaint).toBe("Pain lower left");
    expect(body.fluorideDone).toBe(true);
    expect(body.fluorideDate).toBe("2026-11-06");
    expect(body.sealantDone).toBe(false);
    expect(body.scalingDone).toBeNull();
    expect(body.remarks).toBeNull();
    expect(body.diagnoses).toEqual(["Caries 36", "Gingivitis"]);
  });

  it("trims text and drops blank diagnoses", () => {
    const values = toDentalFormValues(null);
    values.remarks = "  note  ";
    values.diagnoses = [{ value: " a " }, { value: "   " }];
    const body = toDentalRequest(values) as Record<string, unknown>;
    expect(body.remarks).toBe("note");
    expect(body.diagnoses).toEqual(["a"]);
  });

  it("round-trips the mouth photo id so a save never clears it", () => {
    const photo = "0192e0c0-0000-7000-8000-000000000001";
    const values = toDentalFormValues({ imageFileId: photo } as unknown as DentalResponse);
    expect(values.imageFileId).toBe(photo);
    expect((toDentalRequest(values) as Record<string, unknown>).imageFileId).toBe(photo);
  });

  it("sends no mouth photo as null, also for older cached records and drafts without the field", () => {
    const fresh = toDentalFormValues({ chiefComplaint: "x" } as unknown as DentalResponse);
    expect(fresh.imageFileId).toBe("");
    expect((toDentalRequest(fresh) as Record<string, unknown>).imageFileId).toBeNull();

    const draft = { ...fresh };
    delete draft.imageFileId;
    expect((toDentalRequest(draft) as Record<string, unknown>).imageFileId).toBeNull();
  });

  it("no longer maps the referral fields the dental consult used to carry", () => {
    const saved = { chiefComplaint: "x", referredFor: "Extraction", referralPriority: "Urgent", referralNotes: "n", recommendedFacility: "f" };
    const values = toDentalFormValues(saved as unknown as DentalResponse) as Record<string, unknown>;
    for (const name of ["referredFor", "referralPriority", "referralNotes", "recommendedFacility"]) {
      expect(values).not.toHaveProperty(name);
    }
    const body = toDentalRequest(toDentalFormValues(saved as unknown as DentalResponse)) as Record<string, unknown>;
    for (const name of ["referredFor", "referralPriority", "referralNotes", "recommendedFacility"]) {
      expect(body).not.toHaveProperty(name);
    }
  });

  it("drops the removed fields from an older draft and fills what it lacks", () => {
    const fresh = toDentalFormValues(null);
    const draft = { ...fresh, chiefComplaint: "typed", referredFor: "Perio", referralNotes: "old" } as Record<string, unknown>;
    delete draft.sugarConsumption;
    const normalized = normalizeDentalDraft(draft as never) as Record<string, unknown>;
    expect(normalized.chiefComplaint).toBe("typed");
    expect(normalized.sugarConsumption).toBe("");
    expect(normalized).not.toHaveProperty("referredFor");
    expect(normalized).not.toHaveProperty("referralNotes");
    // Nothing else differed: it is the saved form again, in the same key order.
    expect(JSON.stringify(normalizeDentalDraft(draft as never))).toBe(JSON.stringify({ ...fresh, chiefComplaint: "typed" }));
  });

  it("strips the removed fields from a queued write without touching the input", () => {
    const queued = { chiefComplaint: "x", referredFor: "Other", referralPriority: "Early", referralNotes: null, recommendedFacility: "f" };
    expect(withoutRemovedDentalFields(queued)).toEqual({ chiefComplaint: "x" });
    expect(queued.referredFor).toBe("Other");
  });
});

describe("brushing frequency", () => {
  it("offers only the per-day options", () => {
    expect(BRUSHING_FREQUENCY.map((o) => o.value)).toEqual(["MoreThanTwiceADay", "TwiceADay", "OnceADay", "LessThanOnceADay", "Never"]);
    expect(BRUSHING_FREQUENCY.map((o) => o.label)).toEqual(["More than twice a day", "Twice a day", "Once a day", "Less than once a day", "Never"]);
  });

  it.each([
    ["ThreeOrMore", "MoreThanTwiceADay"],
    ["Twice", "OnceADay"],
    ["Once", "OnceADay"],
    ["Occasionally", "LessThanOnceADay"],
    ["Never", "Never"],
    ["OnceADay", "OnceADay"],
    ["TwiceADay", "TwiceADay"],
    ["", ""],
  ])("shows a saved or cached %s as %s", (saved, shown) => {
    expect(currentBrushingFrequency(saved)).toBe(shown);
    expect(toDentalFormValues({ brushingFrequency: saved || null } as unknown as DentalResponse).brushingFrequency).toBe(shown);
  });

  it("does not crash on a missing or unknown value", () => {
    expect(currentBrushingFrequency(undefined)).toBe("");
    expect(currentBrushingFrequency(null)).toBe("");
    expect(currentBrushingFrequency("Whenever")).toBe("Whenever");
  });

  it("maps a draft saved with a legacy value, and sends the new value", () => {
    const draft = { ...toDentalFormValues(null), brushingFrequency: "ThreeOrMore" };
    const normalized = normalizeDentalDraft(draft);
    expect(normalized.brushingFrequency).toBe("MoreThanTwiceADay");
    expect((toDentalRequest(draft) as Record<string, unknown>).brushingFrequency).toBe("MoreThanTwiceADay");
    expect((toDentalRequest(toDentalFormValues(null)) as Record<string, unknown>).brushingFrequency).toBeNull();
  });
});

 it("keeps twice-daily brushing in drafts and save requests", () => {
   const values = { ...toDentalFormValues(null), brushingFrequency: "TwiceADay" };
   expect(normalizeDentalDraft(values).brushingFrequency).toBe("TwiceADay");
   expect((toDentalRequest(values) as Record<string, unknown>).brushingFrequency).toBe("TwiceADay");
 });
