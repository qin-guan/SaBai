/**
 * Referral runs: the trips (bus runs) a referral can be scheduled on. A run has
 * a plain local date ("2026-12-08") and time ("09:00:00") with no time zone.
 * These helpers format them without going through the runtime's time zone, so a
 * run always shows the day and time it was saved as.
 */

/** The runs "Add a clinic day" creates. Mirrors `ReferralRun.DefaultTimes` in the API. */
export const DEFAULT_RUN_TIMES = ['09:00', '13:00'] as const

export interface ReferralRunLike {
  id: string
  date: string
  time: string
  isAcceptingNewReferrals: boolean
}

const RUN_DATE_FORMAT = new Intl.DateTimeFormat('en-GB', {
  weekday: 'short',
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  timeZone: 'UTC',
})

/** "2026-12-08" → "Tue 8 Dec 2026". */
export function formatRunDate(date: string): string {
  const parsed = new Date(`${date.slice(0, 10)}T00:00:00Z`)
  if (Number.isNaN(parsed.getTime()))
    return date
  // Built from the parts: the punctuation between them differs across ICU versions.
  const parts = RUN_DATE_FORMAT.formatToParts(parsed)
  const part = (type: Intl.DateTimeFormatPartTypes) => parts.find(p => p.type === type)?.value
  return `${part('weekday')} ${part('day')} ${part('month')} ${part('year')}`
}

/** "09:00:00" or "09:00" → "9:00 AM"; "13:30:00" → "1:30 PM". */
export function formatRunTime(time: string): string {
  const [hours, minutes] = time.split(':')
  const hour = Number(hours)
  if (!Number.isInteger(hour) || minutes === undefined)
    return time
  return `${hour % 12 || 12}:${minutes.slice(0, 2)} ${hour < 12 ? 'AM' : 'PM'}`
}

/** "09:00:00" → "09:00", the value an `<input type="time">` takes. */
export function toTimeInputValue(time: string): string {
  return time.slice(0, 5)
}

/** An `<input type="time">` value → the "HH:mm:ss" the API takes. */
export function toApiTime(value: string): string {
  return value.length === 5 ? `${value}:00` : value
}

/** "Tue 8 Dec 2026, 9:00 AM". */
export function formatRunLabel(run: { date: string, time: string }): string {
  return `${formatRunDate(run.date)}, ${formatRunTime(run.time)}`
}

/** The run a referral carries (`runDate`/`runTime` are null when it is not scheduled), as a label. */
export function referralRunLabel(referral: { runDate?: string | null, runTime?: string | null }): string | undefined {
  return referral.runDate && referral.runTime ? formatRunLabel({ date: referral.runDate, time: referral.runTime }) : undefined
}

/** Today's local date as "yyyy-MM-dd" (what a date input takes and the API compares against). */
export function todayIsoDate(now: Date = new Date()): string {
  const month = String(now.getMonth() + 1).padStart(2, '0')
  const day = String(now.getDate()).padStart(2, '0')
  return `${now.getFullYear()}-${month}-${day}`
}

/** Zero-padded dates and times sort chronologically as text. */
export function sortRuns<T extends Pick<ReferralRunLike, 'date' | 'time' | 'id'>>(runs: readonly T[]): T[] {
  return [...runs].sort((a, b) => a.date.localeCompare(b.date) || a.time.localeCompare(b.time) || a.id.localeCompare(b.id))
}

/**
 * The runs a referral can be scheduled on: runs still accepting new referrals
 * (the server refuses the rest with 409), plus the run it is on now so the
 * picker can show it even after the run stopped accepting. In departure order.
 */
export function runsToPick<T extends ReferralRunLike>(runs: readonly T[] | undefined, currentRunId?: string | null): T[] {
  return sortRuns((runs ?? []).filter(run => run.isAcceptingNewReferrals || run.id === currentRunId))
}

/** Runs that have not left yet (today or later), for the picker on a new referral. */
export function upcomingRuns<T extends ReferralRunLike>(runs: readonly T[] | undefined, today: string = todayIsoDate()): T[] {
  return (runs ?? []).filter(run => run.date >= today)
}

/** Runs grouped by day, each day's runs in departure order. */
export function groupRunsByDay<T extends Pick<ReferralRunLike, 'date' | 'time' | 'id'>>(runs: readonly T[]): { date: string, runs: T[] }[] {
  const days = new Map<string, T[]>()
  for (const run of sortRuns(runs)) {
    const day = days.get(run.date) ?? []
    day.push(run)
    days.set(run.date, day)
  }
  return [...days.entries()].map(([date, dayRuns]) => ({ date, runs: dayRuns }))
}

/** Which of the default times a day has no run at yet. */
export function missingDefaultTimes(runs: readonly Pick<ReferralRunLike, 'date' | 'time'>[], date: string): string[] {
  const taken = new Set(runs.filter(run => run.date === date).map(run => toTimeInputValue(run.time)))
  return DEFAULT_RUN_TIMES.filter(time => !taken.has(time))
}
