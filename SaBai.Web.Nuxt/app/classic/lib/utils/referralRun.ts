import type { DropdownOption } from "~/classic/components/interactive/RHF/types";
import { isPastDate } from "~/classic/lib/utils/date";

// Referral runs have a plain local date ("2026-12-08") and time ("09:00:00")
// with no timezone. These helpers format them without going through the
// runtime's timezone, so a run always shows the day and time it was saved as.

const RUN_DATE_FORMAT = new Intl.DateTimeFormat("en-GB", {
  weekday: "short",
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});

/** "2026-12-08" -> "Tue 8 Dec 2026". */
export function formatRunDate(date: string) {
  // Built from the parts: the punctuation between them differs across ICU versions.
  const parts = RUN_DATE_FORMAT.formatToParts(new Date(`${date}T00:00:00Z`));
  const part = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((p) => p.type === type)?.value;
  return `${part("weekday")} ${part("day")} ${part("month")} ${part("year")}`;
}

/** "09:00:00" or "09:00" -> "9:00 AM"; "13:30:00" -> "1:30 PM". */
export function formatRunTime(time: string) {
  const [hours, minutes] = time.split(":");
  const hour = Number(hours);
  const period = hour < 12 ? "AM" : "PM";
  return `${hour % 12 || 12}:${minutes} ${period}`;
}

/** "Tue 8 Dec 2026 · 9:00 AM". */
export function formatRun(date: string, time: string) {
  return `${formatRunDate(date)} · ${formatRunTime(time)}`;
}

/** "09:00:00" -> "09:00", the value an `<input type="time">` takes. */
export function toTimeInputValue(time: string) {
  return time.slice(0, 5);
}

/** An `<input type="time">` value ("09:00") as the API's time ("09:00:00"). */
export function toApiTime(time: string) {
  return time.length === 5 ? `${time}:00` : time;
}

/** The run fields on a referral from the referral list. */
type SchedulableReferral = {
  referralRunId: string | null;
  runDate: string | null;
  runTime: string | null;
};

export type ReferralRunGroup<T> = {
  runId: string;
  time: string;
  referrals: T[];
};

export type ReferralRunDay<T> = {
  date: string;
  runs: ReferralRunGroup<T>[];
};

/**
 * Groups referrals by the day of their run, then by the run itself, both in
 * the order they leave. Referrals keep their input order within a run. Those
 * with no run come back separately.
 */
export function groupReferralsByRun<T extends SchedulableReferral>(
  referrals: T[],
): { days: ReferralRunDay<T>[]; unscheduled: T[] } {
  const runsByDate = new Map<string, Map<string, ReferralRunGroup<T>>>();
  const unscheduled: T[] = [];

  for (const referral of referrals) {
    const { referralRunId, runDate, runTime } = referral;
    if (referralRunId == null || runDate == null || runTime == null) {
      unscheduled.push(referral);
      continue;
    }
    const runs =
      runsByDate.get(runDate) ?? new Map<string, ReferralRunGroup<T>>();
    const run = runs.get(referralRunId) ?? {
      runId: referralRunId,
      time: runTime,
      referrals: [],
    };
    run.referrals.push(referral);
    runs.set(referralRunId, run);
    runsByDate.set(runDate, runs);
  }

  // Zero-padded yyyy-MM-dd and HH:MM:SS strings sort chronologically.
  const days = [...runsByDate.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, runs]) => ({
      date,
      runs: [...runs.values()].sort(
        (a, b) =>
          a.time.localeCompare(b.time) || a.runId.localeCompare(b.runId),
      ),
    }));

  return { days, unscheduled };
}

/** The fields of a run (from `GET /referral-runs`) the picker needs. */
export type PickableRun = {
  id: string;
  date: string;
  time: string;
  isAcceptingNewReferrals: boolean;
};

/** Option value for "no run". Not "", which RHFDropdown treats as unanswered. */
export const NO_RUN = "none";

/**
 * Why a run can't take a new referral, or null if it can. The API only checks
 * that a run accepts new referrals; a run on a past day has already left, so
 * the picker disables it too.
 */
export function runUnavailableReason(
  run: PickableRun,
  now: Date = new Date(),
): "closed" | "past" | null {
  if (!run.isAcceptingNewReferrals) return "closed";
  if (isPastDate(run.date, now)) return "past";
  return null;
}

/**
 * Dropdown options for choosing a run: "Not scheduled" first, then every run
 * in the order given (the API lists them in departure order). Closed and past
 * runs are listed but disabled, except the run already saved on the referral,
 * which stays selectable so it still shows what is saved.
 */
export function toRunOptions(
  runs: PickableRun[],
  selectedRunId: string | null = null,
  now: Date = new Date(),
): DropdownOption[] {
  return [
    { label: "Not scheduled", value: NO_RUN },
    ...runs.map((run) => {
      const reason = runUnavailableReason(run, now);
      const suffix = reason ? ` (${reason})` : "";
      return {
        value: run.id,
        label: `${formatRun(run.date, run.time)}${suffix}`,
        disabled: reason !== null && run.id !== selectedRunId,
      };
    }),
  ];
}

/** A picker value as the API's nullable `referralRunId`. */
export function fromRunOption(value: string): string | null {
  return value === NO_RUN || value === "" ? null : value;
}
