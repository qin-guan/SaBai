import { isFutureDate, isPastDate, todayIso } from "~/classic/lib/utils/date";

describe("isFutureDate", () => {
  const now = new Date(2026, 11, 7, 23, 59);

  it("treats tomorrow as future", () => {
    expect(isFutureDate("2026-12-08", now)).toBe(true);
    expect(isFutureDate("2027-01-01", now)).toBe(true);
  });

  it("treats today and earlier as not future, by local calendar day", () => {
    expect(isFutureDate("2026-12-07", now)).toBe(false);
    expect(isFutureDate("2026-12-06", now)).toBe(false);
    expect(isFutureDate("2000-10-10", now)).toBe(false);
    expect(isFutureDate("2026-12-07", new Date(2026, 11, 7, 0, 0))).toBe(false);
  });

  it("ignores empty or malformed values", () => {
    expect(isFutureDate("", now)).toBe(false);
    expect(isFutureDate("not a date", now)).toBe(false);
  });
});

describe("todayIso and isPastDate", () => {
  const now = new Date(2026, 0, 5, 23, 59);

  it("formats the local calendar day, zero padded", () => {
    expect(todayIso(now)).toBe("2026-01-05");
  });

  it("is past only for an earlier day, not today", () => {
    expect(isPastDate("2026-01-04", now)).toBe(true);
    expect(isPastDate("2026-01-05", now)).toBe(false);
    expect(isPastDate("2026-01-06", now)).toBe(false);
  });

  it("ignores empty or malformed values", () => {
    expect(isPastDate("", now)).toBe(false);
    expect(isPastDate("yesterday", now)).toBe(false);
  });
});
