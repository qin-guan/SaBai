/**
 * Consults this user saved on this device (most recent first), for the
 * "Consults done today" panel on the consults worklist. Only IDs and times are
 * stored; names come from the patient list. Cleared on sign-out.
 */
export interface DoneConsult {
  /** The staff user who saved the consult. */
  userId: string
  patientId: string
  visitId: string
  /** When the visit's consult was last saved here (ms since epoch). */
  doneAt: number
}

export const DONE_CONSULTS_KEY = 'sabai:done-consults'

const isSameDay = (a: number, b: number) => new Date(a).toDateString() === new Date(b).toDateString()

/** Reads the stored list, dropping anything that is not a well-formed entry. */
export function parseDoneConsults(raw: string | null | undefined): DoneConsult[] {
  if (!raw)
    return []
  try {
    const parsed: unknown = JSON.parse(raw)
    if (!Array.isArray(parsed))
      return []
    return parsed.filter((e): e is DoneConsult =>
      !!e && typeof e.userId === 'string' && typeof e.patientId === 'string' && typeof e.visitId === 'string'
      && typeof e.doneAt === 'number' && Number.isFinite(e.doneAt))
  }
  catch {
    return []
  }
}

/**
 * The list with this visit's consult at the front. A visit counts once per
 * user however many consults it gets; earlier days are dropped.
 */
export function addDoneConsult(
  list: readonly DoneConsult[],
  userId: string,
  patientId: string,
  visitId: string,
  now: number = Date.now(),
): DoneConsult[] {
  return [
    { userId, patientId, visitId, doneAt: now },
    ...list.filter(e => isSameDay(e.doneAt, now) && !(e.userId === userId && e.visitId === visitId)),
  ]
}

/** The consults this user did on the day of `now`, most recent first. */
export function doneConsultsToday(list: readonly DoneConsult[], userId: string, now: number = Date.now()): DoneConsult[] {
  return list.filter(e => e.userId === userId && isSameDay(e.doneAt, now))
}

/** "14:05", the time the consult was saved. */
export function doneConsultTime(entry: DoneConsult): string {
  return new Date(entry.doneAt).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })
}
