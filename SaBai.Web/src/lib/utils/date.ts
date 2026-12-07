/**
 * True when a `YYYY-MM-DD` value (as produced by `<input type="date">`) falls
 * after today, comparing local calendar days. Empty or unparseable values are
 * not "future" so required/format rules stay with their own checks.
 */
export function isFutureDate(value: string, now: Date = new Date()): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return false;
  const [year, month, day] = match.slice(1).map(Number);
  const today =
    now.getFullYear() * 10000 + (now.getMonth() + 1) * 100 + now.getDate();
  return year * 10000 + month * 100 + day > today;
}
