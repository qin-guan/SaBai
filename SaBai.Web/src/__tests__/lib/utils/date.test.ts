import { isFutureDate } from "@/lib/utils/date";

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
