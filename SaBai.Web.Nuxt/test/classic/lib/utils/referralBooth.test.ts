import { describe, expect, it } from "vitest";
import {
  boothPayload,
  hasPnRole,
  isAdultAt,
  type BoothFormValues,
} from "~/classic/lib/utils/referralBooth";

const values: BoothFormValues = {
  referredToId: "",
  classOfService: "",
  memberInChargeId: "m1",
  guardiansContacted: true,
  descriptionOfService: "  scan  ",
  patientSummaryFromScreening: "   ",
  remarksAtBooth: "",
};

describe("referral booth", () => {
  it("sends blanks as null and trims text", () => {
    expect(boothPayload(values, false)).toEqual({
      referredToId: null,
      memberInChargeId: "m1",
      guardiansContacted: "Yes",
      classOfService: null,
      descriptionOfService: "scan",
      patientSummaryFromScreening: null,
      remarksAtBooth: null,
    });
  });

  it("saves guardians as No for unticked minors and NotApplicable for adults", () => {
    expect(
      boothPayload({ ...values, guardiansContacted: false }, false)
        .guardiansContacted,
    ).toBe("No");
    expect(boothPayload(values, true).guardiansContacted).toBe("NotApplicable");
  });

  it("measures adulthood at the referral date", () => {
    const dob = "2000-06-15T00:00:00Z";
    expect(isAdultAt(dob, "2018-06-16T12:00:00Z")).toBe(true);
    expect(isAdultAt(dob, "2018-06-10T12:00:00Z")).toBe(false);
  });

  it("matches the PN role case-insensitively", () => {
    expect(hasPnRole(["Doctor", " PN "])).toBe(true);
    expect(hasPnRole(["doctor"])).toBe(false);
  });
});
