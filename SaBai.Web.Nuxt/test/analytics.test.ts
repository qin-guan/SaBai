import {
  METRICS,
  barPercent,
  browserUtcOffsetMinutes,
  dailyStatsCsv,
  daysInRange,
  lastDays,
  rangeError,
  toIsoDate,
  axisDayLabel,
  changeFrom,
  changeLabel,
  comparisonRange,
  previousPeriodLabel,
  rangeLabel,
  shiftIsoDate,
  signedDiff,
  yearBefore,
  type DayStats,
} from "~/utils/analytics";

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

describe("comparisonRange", () => {
  const week = { from: "2026-12-03", to: "2026-12-09" };

  it("takes the same number of days just before", () => {
    expect(comparisonRange(week, "previous")).toEqual({ from: "2026-11-26", to: "2026-12-02" });
    expect(comparisonRange({ from: "2026-12-09", to: "2026-12-09" }, "previous")).toEqual({
      from: "2026-12-08",
      to: "2026-12-08",
    });
  });

  it("takes the same dates a year earlier, keeping the length", () => {
    expect(comparisonRange(week, "year")).toEqual({ from: "2025-12-03", to: "2025-12-09" });
    // 2024 is a leap year: the compared run still has as many days as the selected one.
    expect(comparisonRange({ from: "2025-02-25", to: "2025-03-02" }, "year")).toEqual({
      from: "2024-02-25",
      to: "2024-03-01",
    });
    expect(yearBefore("2024-02-29")).toBe("2023-02-28");
  });

  it("starts an earlier clinic on the chosen date", () => {
    expect(comparisonRange(week, "custom", "2026-06-10")).toEqual({ from: "2026-06-10", to: "2026-06-16" });
  });

  it("is null when off, unfinished or the range is not valid", () => {
    expect(comparisonRange(week, "none")).toBeNull();
    expect(comparisonRange(week, "custom", "")).toBeNull();
    expect(comparisonRange({ from: "2026-12-09", to: "2026-12-01" }, "previous")).toBeNull();
  });
});

describe("shiftIsoDate", () => {
  it("crosses month and year boundaries", () => {
    expect(shiftIsoDate("2026-01-01", -1)).toBe("2025-12-31");
    expect(shiftIsoDate("2026-02-27", 2)).toBe("2026-03-01");
  });
});

describe("changeFrom and changeLabel", () => {
  it("gives the difference and the percentage", () => {
    expect(changeLabel(changeFrom(52, 40))).toBe("+12 (+30%)");
    expect(changeLabel(changeFrom(36, 40))).toBe("−4 (−10%)");
  });

  it("leaves the percentage out when there was nothing before", () => {
    expect(changeFrom(9, 0).percent).toBeNull();
    expect(changeLabel(changeFrom(9, 0))).toBe("+9");
  });

  it("says when nothing changed", () => {
    expect(changeLabel(changeFrom(5, 5))).toBe("No change");
    expect(signedDiff(0)).toBe("");
    expect(signedDiff(-3)).toBe("−3");
  });
});

describe("labels", () => {
  it("names a single day and a run of days", () => {
    expect(rangeLabel({ from: "2026-12-08", to: "2026-12-08" })).toBe("Tue, 8 Dec 2026");
    expect(rangeLabel({ from: "2025-11-30", to: "2025-12-09" })).toBe("30 Nov – 9 Dec 2025");
    expect(rangeLabel({ from: "2025-12-28", to: "2026-01-03" })).toBe("28 Dec 2025 – 3 Jan 2026");
  });

  it("splits the axis label into weekday and day", () => {
    expect(axisDayLabel("2026-12-09")).toEqual(["W", "9"]);
    expect(previousPeriodLabel(1)).toBe("Day before");
    expect(previousPeriodLabel(7)).toBe("7 days before");
  });
});
