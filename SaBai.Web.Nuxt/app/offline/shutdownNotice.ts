/**
 * The API's last server-sent event before it goes down for an update:
 * `shutdown` with `{"expectedDowntimeSeconds":30}`, after which it closes the stream.
 */

export const DEFAULT_DOWNTIME_SECONDS = 30
export const MIN_DOWNTIME_SECONDS = 1
export const MAX_DOWNTIME_SECONDS = 120

/**
 * How long the server said it will be away, in ms. Anything missing or not a
 * number falls back to the default; the rest is clamped, so a bad value can
 * neither end the window at once nor hide a real outage for long.
 */
export function parseShutdownNotice(data: unknown): number {
  let seconds = DEFAULT_DOWNTIME_SECONDS
  try {
    const value = (JSON.parse(String(data)) as { expectedDowntimeSeconds?: unknown } | null)?.expectedDowntimeSeconds
    if (typeof value === 'number' && Number.isFinite(value)) seconds = value
  }
  catch {
    // Not a notice this version understands: assume the usual.
  }
  return Math.min(MAX_DOWNTIME_SECONDS, Math.max(MIN_DOWNTIME_SECONDS, seconds)) * 1000
}
