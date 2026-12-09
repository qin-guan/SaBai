import type {
  SaBaiAPIEndpointsAnalyticsDailyGetDayStats,
  SaBaiAPIEndpointsAnalyticsDailyGetDiagnosisCategoryStats,
} from "@sabai/sdk/types";

export type DayStats = SaBaiAPIEndpointsAnalyticsDailyGetDayStats;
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
}

/** Every per-day count, in the order the clinic walks through them. */
export const METRICS: readonly MetricInfo[] = [
  {
    key: "registrations",
    label: "Registered",
    hint: "New patients registered",
  },
  { key: "visits", label: "Check-ins", hint: "Visits started" },
  {
    key: "patientsSeen",
    label: "Patients seen",
    hint: "Distinct patients with a visit",
  },
  { key: "vitals", label: "Vitals", hint: "Vitals station records" },
  { key: "eyesight", label: "Vision", hint: "Vision station records" },
  { key: "dental", label: "Dental", hint: "Dental station records" },
  { key: "consults", label: "Consults", hint: "Doctor consults" },
  { key: "diagnoses", label: "Diagnoses", hint: "Diagnoses recorded" },
  {
    key: "referralsCreated",
    label: "Referrals made",
    hint: "Referrals raised by doctors",
  },
  {
    key: "referralsOut",
    label: "Referrals out",
    hint: "Patients on a bus run leaving that day",
  },
  { key: "ordersPlaced", label: "Orders", hint: "Pharmacy orders placed" },
  {
    key: "ordersDispensed",
    label: "Dispensed",
    hint: "Pharmacy orders handed out",
  },
  {
    key: "unitsDispensed",
    label: "Units dispensed",
    hint: "Units of medication handed out",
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

export const RANGE_PRESETS = [
  { days: 7, label: "7 days" },
  { days: 14, label: "14 days" },
  { days: 30, label: "30 days" },
  { days: 90, label: "90 days" },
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
