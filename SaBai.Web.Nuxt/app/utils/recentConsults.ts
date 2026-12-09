/**
 * Consults this user recently opened or saved on this device (most recent
 * first), for the "Recent consults" panel on the consult screens. Only IDs and
 * times are stored; names come from the patient list. Cleared on sign-out.
 */
export interface RecentConsult {
  patientId: string
  visitId: string
  /** When the visit's consult screen was last opened (ms since epoch). */
  openedAt: number
  /** When a consult of the visit was last saved or amended here, if ever. */
  editedAt?: number
}

export type RecentConsultAction = 'opened' | 'edited'

export const RECENT_CONSULTS_KEY = 'sabai:recent-consults'
export const MAX_RECENT_CONSULTS = 10

const isTime = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value)

/** Reads the stored list, dropping anything that is not a well-formed entry. */
export function parseRecentConsults(raw: string | null | undefined): RecentConsult[] {
  if (!raw)
    return []
  try {
    const parsed: unknown = JSON.parse(raw)
    if (!Array.isArray(parsed))
      return []
    return parsed
      .filter((e): e is RecentConsult =>
        !!e && typeof e.patientId === 'string' && typeof e.visitId === 'string' && isTime(e.openedAt)
        && (e.editedAt === undefined || isTime(e.editedAt)))
      .slice(0, MAX_RECENT_CONSULTS)
  }
  catch {
    return []
  }
}

/** The list with this visit's consult moved to the front; an edit is remembered when the visit is opened again. */
export function touchRecentConsult(
  list: readonly RecentConsult[],
  patientId: string,
  visitId: string,
  action: RecentConsultAction,
  now: number = Date.now(),
): RecentConsult[] {
  const existing = list.find(e => e.visitId === visitId)
  const entry: RecentConsult = {
    patientId,
    visitId,
    openedAt: action === 'opened' || !existing ? now : existing.openedAt,
    ...(action === 'edited' ? { editedAt: now } : existing?.editedAt !== undefined ? { editedAt: existing.editedAt } : {}),
  }
  return [entry, ...list.filter(e => e.visitId !== visitId)].slice(0, MAX_RECENT_CONSULTS)
}

/** "Edited 14:05" / "Opened 8 Dec, 09:30": the date is left out for today. */
export function describeRecentConsult(entry: RecentConsult, now: Date = new Date()): string {
  const edited = entry.editedAt !== undefined
  const at = new Date(edited ? entry.editedAt! : entry.openedAt)
  const time = at.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })
  const when = at.toDateString() === now.toDateString()
    ? time
    : `${at.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}, ${time}`
  return `${edited ? 'Edited' : 'Opened'} ${when}`
}
