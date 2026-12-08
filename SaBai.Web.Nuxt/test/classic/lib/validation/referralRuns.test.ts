import {
  clinicDayFormSchema,
  editRunFormSchema,
  isAllowedRunDate,
  newRunFormSchema,
  PAST_RUN_DATE_MESSAGE,
} from "~/classic/lib/validation/referralRuns";

const NOW = new Date(2026, 11, 8, 10, 0);

describe("isAllowedRunDate", () => {
  it("allows today and later, and a past day only when it is the saved one", () => {
    expect(isAllowedRunDate("2026-12-08", undefined, NOW)).toBe(true);
    expect(isAllowedRunDate("2026-12-09", undefined, NOW)).toBe(true);
    expect(isAllowedRunDate("2026-12-07", undefined, NOW)).toBe(false);
    expect(isAllowedRunDate("2026-12-07", "2026-12-07", NOW)).toBe(true);
    expect(isAllowedRunDate("2026-12-06", "2026-12-07", NOW)).toBe(false);
  });
});

describe("referral run form schemas", () => {
  const future = "2999-01-01";

  it("a clinic day needs a valid date that is not in the past", () => {
    expect(clinicDayFormSchema.safeParse({ date: future }).success).toBe(true);
    const empty = clinicDayFormSchema.safeParse({ date: "" });
    expect(empty.error?.issues[0].message).toBe("Enter a valid date");
    const past = clinicDayFormSchema.safeParse({ date: "2000-01-01" });
    expect(past.error?.issues[0].message).toBe(PAST_RUN_DATE_MESSAGE);
  });

  it("a new run needs a time, as HH:MM or HH:MM:SS", () => {
    const base = { date: future, isAcceptingNewReferrals: true };
    expect(newRunFormSchema.safeParse({ ...base, time: "09:00" }).success).toBe(
      true,
    );
    expect(
      newRunFormSchema.safeParse({ ...base, time: "09:00:00" }).success,
    ).toBe(true);
    expect(newRunFormSchema.safeParse({ ...base, time: "" }).success).toBe(
      false,
    );
  });

  it("an edit may keep a past date but not move to another past day", () => {
    const schema = editRunFormSchema("2000-01-01");
    const base = { time: "09:00", isAcceptingNewReferrals: false };
    expect(schema.safeParse({ ...base, date: "2000-01-01" }).success).toBe(
      true,
    );
    const moved = schema.safeParse({ ...base, date: "2000-01-02" });
    expect(moved.error?.issues[0]).toMatchObject({
      message: PAST_RUN_DATE_MESSAGE,
      path: ["date"],
    });
  });
});
