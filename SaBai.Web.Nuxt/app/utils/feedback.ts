/**
 * Optional staff ratings after the main station actions (see `notifySaved`).
 * Asked at most once a day per action and person on a device; never after they
 * turn it off.
 */

/** Phrases that finish "How was …?" in the prompt. */
export const FEEDBACK_ACTIONS = {
  'patient.register': 'registering this patient',
  'visit.start': 'starting this visit',
  'vitals.save': 'saving vitals',
  'vision.save': 'saving the vision record',
  'dental.save': 'saving the dental consult',
  'consult.save': 'saving the consult',
  'order.place': 'ordering medication',
  'order.dispense': 'dispensing this order',
  'referral.save': 'saving the referral',
  'stock.add': 'adding stock',
} as const

export type FeedbackAction = keyof typeof FEEDBACK_ACTIONS

/** Short names for the admin summary. */
export const FEEDBACK_ACTION_LABELS: Record<FeedbackAction, string> = {
  'patient.register': 'Register patient',
  'visit.start': 'Start visit',
  'vitals.save': 'Save vitals',
  'vision.save': 'Save vision record',
  'dental.save': 'Save dental consult',
  'consult.save': 'Save consult',
  'order.place': 'Order medication',
  'order.dispense': 'Dispense order',
  'referral.save': 'Save referral',
  'stock.add': 'Add stock',
}

export function feedbackActionLabel(action: string): string {
  return FEEDBACK_ACTION_LABELS[action as FeedbackAction] ?? action
}

export const FEEDBACK_RATINGS = [
  { value: 1, label: 'Difficult' },
  { value: 2, label: 'Awkward' },
  { value: 3, label: 'Acceptable' },
  { value: 4, label: 'Easy' },
  { value: 5, label: 'Straightforward' },
] as const

export const FEEDBACK_COMMENT_MAX = 1000

/** How long an untouched prompt stays on screen. */
export const FEEDBACK_VISIBLE_MS = 20_000

/** What a device remembers about asking one person. */
export interface FeedbackAsked {
  /** They chose "Don't ask again". */
  off: boolean
  /** The local day (`YYYY-MM-DD`) each action was last asked about. */
  asked: Record<string, string>
}

export const neverAsked = (): FeedbackAsked => ({ off: false, asked: {} })

/** Whether to ask about `action` now: not turned off, and not already asked today. */
export function shouldAskFeedback(action: FeedbackAction, state: FeedbackAsked, today: string): boolean {
  return !state.off && state.asked[action] !== today
}

/** The state after asking about `action` today. Days other than today are dropped, so it never grows. */
export function afterAsking(action: FeedbackAction, state: FeedbackAsked, today: string): FeedbackAsked {
  const asked = Object.fromEntries(Object.entries(state.asked).filter(([, day]) => day === today))
  return { off: state.off, asked: { ...asked, [action]: today } }
}

/** A stored state read back, tolerating anything unexpected in storage. */
export function parseFeedbackAsked(raw: string | null): FeedbackAsked {
  try {
    const value = JSON.parse(raw ?? 'null') as Partial<FeedbackAsked> | null
    if (!value || typeof value !== 'object')
      return neverAsked()
    const asked = value.asked && typeof value.asked === 'object' ? value.asked : {}
    return {
      off: value.off === true,
      asked: Object.fromEntries(Object.entries(asked).filter(([, day]) => typeof day === 'string')),
    }
  }
  catch {
    return neverAsked()
  }
}

/** A rating waiting to reach the server. */
export interface FeedbackEntry {
  id: string
  action: FeedbackAction
  rating: number
  comment?: string
}

/** The queue with `entry` added; a later version of the same rating (its comment) replaces the earlier one. */
export function queueFeedback(queue: readonly FeedbackEntry[], entry: FeedbackEntry): FeedbackEntry[] {
  return [...queue.filter(e => e.id !== entry.id), entry]
}

/** "4.2" for an average rating. */
export function formatAverageRating(average: number): string {
  return average.toFixed(1)
}
