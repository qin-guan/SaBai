import type {
  SaBaiAPIEndpointsAnalyticsAgeGroupKey,
  SaBaiAPIEndpointsAnalyticsDailyGetDayStats,
  SaBaiAPIEndpointsAnalyticsDailyGetDiagnosisCategoryStats,
} from "@sabai/sdk/types";

export type DayStats = SaBaiAPIEndpointsAnalyticsDailyGetDayStats;
/** Which patients are counted, by their age on the day of each record. */
export type AgeGroup = SaBaiAPIEndpointsAnalyticsAgeGroupKey;

export const AGE_GROUPS: readonly { value: AgeGroup; label: string }[] = [
  { value: "All", label: "Everyone" },
  { value: "Under18", label: "Under 18" },
  { value: "Adult", label: "18 and over" },
];
/** An inclusive range of local days, as `YYYY-MM-DD`. */
export interface DateRange {
  from: string;
  to: string;
}

export type MetricKey = Exclude<keyof DayStats, "date">;

export interface MetricInfo {
  key: MetricKey;
  label: string;
  /** What is counted, shown under the chart and as a column hint. */
  hint: string;
  /** How the number is worked out, for the "How the numbers are counted" list. */
  detail: string;
}

/** Every per-day count, in the order the clinic walks through them. */
export const METRICS: readonly MetricInfo[] = [
  {
    key: "registrations",
    label: "Registered",
    hint: "New patients registered",
    detail:
      "Patient records created that day. Registering a patient also checks them in, so every new patient is in Patients seen too.",
  },
  {
    key: "patientsSeen",
    label: "Patients seen",
    hint: "Patients checked in",
    detail:
      "Patients with a visit (a check-in) dated that day, new and returning. A patient checked in twice the same day counts once. The total counts each patient once however many days they came, so it can be less than the days added up.",
  },
  {
    key: "vitals",
    label: "Vitals",
    hint: "Vitals station records",
    detail: "Vitals records, by the day they were first saved. A visit has at most one, so edits later don't add to it.",
  },
  {
    key: "eyesight",
    label: "Vision",
    hint: "Vision station records",
    detail: "Vision records, by the day they were first saved. At most one per visit.",
  },
  {
    key: "dental",
    label: "Dental",
    hint: "Dental station records",
    detail: "Dental records, by the day they were first saved. At most one per visit.",
  },
  {
    key: "consults",
    label: "Consults",
    hint: "Doctor consults",
    detail: "Doctor consults, by the consult's date. A patient seen by two doctors on one visit counts twice.",
  },
  {
    key: "diagnoses",
    label: "Diagnoses",
    hint: "Diagnoses recorded",
    detail:
      "Diagnoses written in those consults, by the consult's date. One consult can have several, so this can be higher than Consults.",
  },
  {
    key: "referralsCreated",
    label: "Referrals made",
    hint: "Referrals raised by doctors",
    detail: "Referrals (medical and dental), by the day they were raised.",
  },
  {
    key: "referralsOut",
    label: "Referrals out",
    hint: "Patients on a bus run leaving that day",
    detail:
      "Referrals put on a bus run, by the day the bus leaves, which can be days after the referral was made.",
  },
  {
    key: "ordersPlaced",
    label: "Orders",
    hint: "Pharmacy orders placed",
    detail: "Pharmacy orders, one per medicine prescribed, by the day they were placed. Cancelled orders are included.",
  },
  {
    key: "ordersDispensed",
    label: "Dispensed",
    hint: "Pharmacy orders dispensed",
    detail: "Orders handed out, by the day they were dispensed. Orders still waiting or cancelled are left out.",
  },
  {
    key: "unitsDispensed",
    label: "Units dispensed",
    hint: "Units of medication dispensed",
    detail: "The quantities of those dispensed orders added up, e.g. two orders of 10 tablets make 20.",
  },
];

/** The headline tiles: the key number for each station. */
export const SUMMARY_KEYS: readonly MetricKey[] = [
  "patientsSeen",
  "registrations",
  "vitals",
  "eyesight",
  "dental",
  "consults",
  "referralsCreated",
  "referralsOut",
  "ordersDispensed",
];

/** The clinic runs for about ten days at a time, so the quick ranges are a day, a week and the whole event. */
export const RANGE_PRESETS = [
  { days: 1, label: "Today" },
  { days: 7, label: "Last 7 days" },
  { days: 10, label: "Last 10 days" },
] as const;

/** Longest range the API accepts. */
export const MAX_RANGE_DAYS = 93;

export function metricInfo(key: MetricKey): MetricInfo {
  return METRICS.find((m) => m.key === key) ?? METRICS[0]!;
}

/** `YYYY-MM-DD` of a date in the browser's local time. */
export function toIsoDate(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** The last `days` days, ending today (inclusive). */
export function lastDays(days: number, today: Date = new Date()) {
  const from = new Date(
    today.getFullYear(),
    today.getMonth(),
    today.getDate() - (days - 1),
  );
  return { from: toIsoDate(from), to: toIsoDate(today) };
}

/** Inclusive number of days between two `YYYY-MM-DD` dates. */
export function daysInRange(from: string, to: string): number {
  const ms = Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`);
  return Math.round(ms / 86_400_000) + 1;
}

/** Why a range can't be requested, or null when it is fine. */
export function rangeError(from: string, to: string): string | null {
  if (!from || !to) return "Choose a start and end date.";
  const days = daysInRange(from, to);
  if (Number.isNaN(days) || days < 1)
    return "The end date can't be before the start date.";
  if (days > MAX_RANGE_DAYS) return `Choose at most ${MAX_RANGE_DAYS} days.`;
  return null;
}

/** Minutes east of UTC for the browser's current time zone, so days match the clinic's wall clock. */
export function browserUtcOffsetMinutes(now: Date = new Date()): number {
  // getTimezoneOffset is minutes *behind* UTC; `|| 0` avoids -0.
  return -now.getTimezoneOffset() || 0;
}

/** Short weekday and day, e.g. "Mon 7", from a `YYYY-MM-DD` string. */
export function shortDayLabel(date: string): string {
  return new Date(`${date}T00:00:00Z`).toLocaleDateString("en-GB", {
    weekday: "short",
    day: "numeric",
    timeZone: "UTC",
  });
}

/** Full day, e.g. "Mon, 7 Dec 2026", from a `YYYY-MM-DD` string. */
export function longDayLabel(date: string): string {
  return new Date(`${date}T00:00:00Z`).toLocaleDateString("en-GB", {
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
}

/** Height of a bar as a percentage of the chart; non-zero values always get a visible sliver. */
export function barPercent(value: number, max: number): number {
  if (value <= 0 || max <= 0) return 0;
  return Math.max(2, Math.round((value / max) * 100));
}

export function diagnosisCategoryLabel(
  category: SaBaiAPIEndpointsAnalyticsDailyGetDiagnosisCategoryStats["category"],
): string {
  return category ?? "Uncategorised";
}

/** One CSV row per day plus a final total row, ready to open in a spreadsheet. */
export function dailyStatsCsv(
  days: readonly DayStats[],
  totals: DayStats,
): string {
  const header = ["Date", ...METRICS.map((m) => m.label)];
  const row = (label: string, d: DayStats) => [
    label,
    ...METRICS.map((m) => String(d[m.key])),
  ];
  return [header, ...days.map((d) => row(d.date, d)), row("Total", totals)]
    .map((cells) => cells.map(csvCell).join(","))
    .join("\r\n");
}

/** A CSV cell, quoted when it holds a comma, quote or line break. */
export function csvCell(value: string): string {
  return /[",\r\n]/.test(value) ? `"${value.replaceAll('"', '""')}"` : value;
}

/** What the selected days are set against. */
export type CompareMode = "none" | "previous" | "year" | "custom";

/** A `YYYY-MM-DD` date moved by whole days. */
export function shiftIsoDate(date: string, days: number): string {
  const moved = new Date(Date.parse(`${date}T00:00:00Z`) + days * 86_400_000);
  return moved.toISOString().slice(0, 10);
}

/** The same day a year earlier; 29 February becomes 28 February. */
export function yearBefore(date: string): string {
  const [year, month, day] = date.split("-").map(Number) as [number, number, number];
  const lastOfMonth = new Date(Date.UTC(year - 1, month, 0)).getUTCDate();
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${year - 1}-${pad(month)}-${pad(Math.min(day, lastOfMonth))}`;
}

/**
 * The days to compare a range with, always as many days as the range itself:
 * the days just before it, the same dates a year earlier, or a run starting on
 * `customFrom` (for an earlier clinic that fell on other dates). Null when
 * nothing is compared or the choice is incomplete.
 */
export function comparisonRange(range: DateRange, mode: CompareMode, customFrom = ""): DateRange | null {
  if (mode === "none" || rangeError(range.from, range.to) !== null) return null;
  const days = daysInRange(range.from, range.to);
  let from: string;
  if (mode === "previous") from = shiftIsoDate(range.from, -days);
  else if (mode === "year") from = yearBefore(range.from);
  else if (/^\d{4}-\d{2}-\d{2}$/.test(customFrom) && !Number.isNaN(Date.parse(customFrom))) from = customFrom;
  else return null;
  return { from, to: shiftIsoDate(from, days - 1) };
}

/** "the day before" / "the 7 days before": what the previous-period choice means for this range. */
export function previousPeriodLabel(days: number): string {
  return days === 1 ? "Day before" : `${days} days before`;
}

/** A range in words, e.g. "Tue, 8 Dec 2026" or "2 Dec – 8 Dec 2026". */
export function rangeLabel(range: DateRange): string {
  if (range.from === range.to) return longDayLabel(range.from);
  const short = (date: string, withYear: boolean) =>
    new Date(`${date}T00:00:00Z`).toLocaleDateString("en-GB", {
      day: "numeric",
      month: "short",
      year: withYear ? "numeric" : undefined,
      timeZone: "UTC",
    });
  const sameYear = range.from.slice(0, 4) === range.to.slice(0, 4);
  return `${short(range.from, !sameYear)} – ${short(range.to, true)}`;
}

export interface Change {
  diff: number;
  /** Null when there was nothing before, where a percentage means nothing. */
  percent: number | null;
  direction: "up" | "down" | "same";
}

export function changeFrom(current: number, previous: number): Change {
  const diff = current - previous;
  return {
    diff,
    percent: previous > 0 ? Math.round((diff / previous) * 100) : null,
    direction: diff > 0 ? "up" : diff < 0 ? "down" : "same",
  };
}

/** "+12 (+30%)", "−4 (−10%)", "No change"; the percentage is left out when there was nothing before. */
export function changeLabel(change: Change): string {
  if (change.direction === "same") return "No change";
  const sign = change.diff > 0 ? "+" : "−";
  const amount = `${sign}${Math.abs(change.diff).toLocaleString("en-GB")}`;
  return change.percent === null ? amount : `${amount} (${sign}${Math.abs(change.percent)}%)`;
}

/** "+3" / "−2" / "" for the small day-to-day figures in the table. */
export function signedDiff(diff: number): string {
  if (diff === 0) return "";
  return `${diff > 0 ? "+" : "−"}${Math.abs(diff).toLocaleString("en-GB")}`;
}

/** Two-line axis label parts, e.g. ["W", "9"], so ten days fit across a phone. */
export function axisDayLabel(date: string): [string, string] {
  const d = new Date(`${date}T00:00:00Z`);
  return [d.toLocaleDateString("en-GB", { weekday: "narrow", timeZone: "UTC" }), String(d.getUTCDate())];
}
