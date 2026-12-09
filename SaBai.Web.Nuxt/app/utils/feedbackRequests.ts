import type { FeedbackAction } from '~/utils/feedback'

/**
 * Hands "this main action just succeeded" from wherever it was saved to the
 * one place that decides whether to ask for a rating (`useFeedbackPrompts`, in
 * the layout). Saves never wait on it and work the same when nothing listens.
 */
type Listener = (action: FeedbackAction) => void

let listener: Listener | null = null

export function requestFeedback(action: FeedbackAction): void {
  listener?.(action)
}

/** Sets who is asked; returns a function that stops it. */
export function onFeedbackRequested(next: Listener): () => void {
  listener = next
  return () => {
    if (listener === next)
      listener = null
  }
}
