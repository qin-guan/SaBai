import { describe, expect, it } from "vitest";
import { partyPayload } from "~/classic/lib/utils/referralParty";

describe("referral party", () => {
  it("sends blanks as null and trims the results", () => {
    expect(
      partyPayload({
        memberOnRunId: "",
        presentAtReferralParty: true,
        referralPartyResults: "   ",
        followUp: false,
        doctorsUpdated: true,
      }),
    ).toEqual({
      memberOnRunId: null,
      presentAtReferralParty: true,
      referralPartyResults: null,
      followUp: false,
      doctorsUpdated: true,
    });
    expect(
      partyPayload({
        memberOnRunId: "m1",
        presentAtReferralParty: false,
        referralPartyResults: " seen ",
        followUp: true,
        doctorsUpdated: false,
      }),
    ).toMatchObject({ memberOnRunId: "m1", referralPartyResults: "seen" });
  });
});
