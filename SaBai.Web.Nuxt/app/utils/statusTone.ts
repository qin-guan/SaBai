/**
 * Meaning of a status, shared by every badge and tinted marker:
 * - success: done well (Dispensed, Completed, Settled)
 * - warning: waiting or needs a look (Pending, Low stock, New)
 * - danger: failed, out, critical (Cancelled, Out of stock, Locked)
 * - info: in progress or informational (Seen, Outgoing)
 * - neutral: ordinary or inactive
 */
export type StatusTone = 'success' | 'warning' | 'danger' | 'info' | 'neutral'

/**
 * Colours of `<StatusBadge>` tones, for places that tint something other than
 * a badge (a select styled as a status, a row marker). One map, so a state
 * looks the same on every screen.
 */
export const STATUS_TONE_CLASSES: Record<StatusTone, string> = {
  success: 'border-success/40 bg-success-subtle text-success',
  warning: 'border-warning-border bg-warning-subtle text-warning',
  danger: 'border-destructive/40 bg-destructive-subtle text-destructive',
  info: 'border-band-border bg-accent text-accent-foreground',
  neutral: 'border-border bg-muted text-muted-foreground',
}
