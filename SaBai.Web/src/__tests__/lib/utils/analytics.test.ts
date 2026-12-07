import {
  METRICS,
  barPercent,
  browserUtcOffsetMinutes,
  dailyStatsCsv,
  daysInRange,
  lastDays,
  rangeError,
  toIsoDate,
  type DayStats,
} from "@/lib/utils/analytics";

const day = (date: string, n: number): DayStats => ({
  date,
  registrations: n,
  visits: n,
  patientsSeen: n,
  vitals: n,
  eyesight: n,
  dental: n,
  consults: n,
  diagnoses: n,
  referralsCreated: n,
  referralsOut: n,
  ordersPlaced: n,
  ordersDispensed: n,
  unitsDispensed: n,
});

describe("lastDays", () => {
  it("ends today and covers the requested number of days", () => {
    const range = lastDays(7, new Date(2026, 11, 7));
    expect(range).toEqual({ from: "2026-12-01", to: "2026-12-07" });
    expect(daysInRange(range.from, range.to)).toBe(7);
  });

  it("crosses month and year boundaries", () => {
    expect(lastDays(3, new Date(2026, 0, 1))).toEqual({
      from: "2025-12-30",
      to: "2026-01-01",
    });
  });
});

describe("toIsoDate", () => {
  it("zero-pads month and day in local time", () => {
    expect(toIsoDate(new Date(2026, 2, 5))).toBe("2026-03-05");
  });
});

describe("rangeError", () => {
  it("accepts a normal range", () => {
    expect(rangeError("2026-12-01", "2026-12-07")).toBeNull();
    expect(rangeError("2026-12-07", "2026-12-07")).toBeNull();
  });

  it("rejects missing, reversed and over-long ranges", () => {
    expect(rangeError("", "2026-12-07")).not.toBeNull();
    expect(rangeError("2026-12-08", "2026-12-07")).not.toBeNull();
    expect(rangeError("2026-01-01", "2026-12-07")).toMatch(/at most 93/);
  });

  it("allows exactly 93 days", () => {
    expect(rangeError("2026-09-06", "2026-12-07")).toBeNull();
    expect(rangeError("2026-09-05", "2026-12-07")).not.toBeNull();
  });
});

describe("browserUtcOffsetMinutes", () => {
  it("is never negative zero", () => {
    expect(Object.is(browserUtcOffsetMinutes(new Date()), -0)).toBe(false);
  });
});

describe("barPercent", () => {
  it("is 0 for nothing and scales to the max", () => {
    expect(barPercent(0, 10)).toBe(0);
    expect(barPercent(10, 10)).toBe(100);
    expect(barPercent(5, 10)).toBe(50);
    expect(barPercent(3, 0)).toBe(0);
  });

  it("keeps small non-zero values visible", () => {
    expect(barPercent(1, 1000)).toBe(2);
  });
});

describe("dailyStatsCsv", () => {
  it("writes a header, one row per day and a total row", () => {
    const csv = dailyStatsCsv(
      [day("2026-12-06", 1), day("2026-12-07", 2)],
      day("2026-12-06", 3),
    );
    const lines = csv.split("\r\n");
    expect(lines).toHaveLength(4);
    expect(lines[0]).toBe(["Date", ...METRICS.map((m) => m.label)].join(","));
    expect(lines[1].startsWith("2026-12-06,1,1")).toBe(true);
    expect(lines[3].startsWith("Total,3,3")).toBe(true);
  });
});
