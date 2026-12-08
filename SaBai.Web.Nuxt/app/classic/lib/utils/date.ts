/**
 * True when a `YYYY-MM-DD` value (as produced by `<input type="date">`) falls
 * after today, comparing local calendar days. Empty or unparseable values are
 * not "future" so required/format rules stay with their own checks.
 */
export function isFutureDate(value: string, now: Date = new Date()): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return false;
  const [year, month, day] = match.slice(1).map(Number) as [
    number,
    number,
    number,
  ];
  const today =
    now.getFullYear() * 10000 + (now.getMonth() + 1) * 100 + now.getDate();
  return year * 10000 + month * 100 + day > today;
}

/** Today's local calendar day as `YYYY-MM-DD`. */
export function todayIso(now: Date = new Date()): string {
  const pad = (n: number) => n.toString().padStart(2, "0");
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

/** True when a `YYYY-MM-DD` day is before today, comparing local calendar days. */
export function isPastDate(value: string, now: Date = new Date()): boolean {
  // Zero-padded YYYY-MM-DD strings sort chronologically.
  return /^\d{4}-\d{2}-\d{2}$/.test(value) && value < todayIso(now);
}
