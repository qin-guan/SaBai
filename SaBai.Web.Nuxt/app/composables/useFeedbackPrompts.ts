import { saBaiAPIEndpointsFeedbackSavePutEndpoint } from '@sabai/sdk/clients'
import { useEventListener } from '@vueuse/core'
import { markRaw } from 'vue'
import { toast } from 'vue-sonner'
import FeedbackToast from '~/components/app/FeedbackToast.vue'
import { onFeedbackRequested } from '~/utils/feedbackRequests'

const QUEUE_KEY = 'sabai.feedback.queue'
const askedKey = (userId: string) => `sabai.feedback.asked.${userId}`

function readQueue(): FeedbackEntry[] {
  try {
    const value = JSON.parse(localStorage.getItem(QUEUE_KEY) ?? '[]') as unknown
    return Array.isArray(value) ? value as FeedbackEntry[] : []
  }
  catch {
    return []
  }
}

let flushing = false

/** Sends every waiting rating; ones that can't reach the server stay for the next try, ones it refuses are dropped. */
async function flushFeedback(): Promise<void> {
  if (flushing)
    return
  flushing = true
  try {
    for (const entry of readQueue()) {
      try {
        await saBaiAPIEndpointsFeedbackSavePutEndpoint({
          ...apiConfig,
          path: { id: entry.id },
          body: { action: entry.action, rating: entry.rating, comment: entry.comment ?? null },
        }).unwrap()
      }
      catch (error) {
        if (isNetworkError(error))
          return
      }
      // Re-read: a comment may have been added to this rating while it was being sent.
      const now = readQueue()
      const current = now.find(e => e.id === entry.id)
      if (current && JSON.stringify(current) === JSON.stringify(entry))
        localStorage.setItem(QUEUE_KEY, JSON.stringify(now.filter(e => e.id !== entry.id)))
    }
  }
  finally {
    flushing = false
  }
}

/** Keeps a rating on the device until the server has it, so one given on a bad connection is not lost. */
export function sendFeedback(entry: FeedbackEntry): void {
  localStorage.setItem(QUEUE_KEY, JSON.stringify(queueFeedback(readQueue(), entry)))
  void flushFeedback().then(() => {
    // A newer version queued while the first was in flight.
    if (readQueue().length > 0 && navigator.onLine)
      void flushFeedback()
  })
}

/**
 * Asks, after a main action, how easy it was: a small card among the toasts
 * with a 1 to 5 scale and an optional comment. Entirely optional: it goes away
 * by itself, is asked at most once a day per action, and can be turned off.
 * Mounted once, in the layout.
 */
export function useFeedbackPrompts() {
  const { user } = useCurrentUser()

  const read = () => parseFeedbackAsked(user.value ? localStorage.getItem(askedKey(user.value.id)) : null)
  const write = (state: FeedbackAsked) => user.value && localStorage.setItem(askedKey(user.value.id), JSON.stringify(state))

  function ask(action: FeedbackAction) {
    if (!user.value)
      return
    const today = toIsoDate(new Date())
    const state = read()
    if (!shouldAskFeedback(action, state, today))
      return
    write(afterAsking(action, state, today))
    const id = uuidv7()
    const toastId = `feedback-${id}`
    toast.custom(markRaw(FeedbackToast), {
      id: toastId,
      // The card closes itself (it waits while someone is using it).
      duration: Number.POSITIVE_INFINITY,
      componentProps: {
        action,
        onRate: (rating: number, comment?: string) => sendFeedback({ id, action, rating, comment }),
        onClose: () => toast.dismiss(toastId),
        onStop: () => {
          write({ ...read(), off: true })
          toast.dismiss(toastId)
        },
      },
    })
  }

  const stop = onFeedbackRequested(ask)
  onScopeDispose(stop)
  onMounted(() => void flushFeedback())
  useEventListener(window, 'online', () => void flushFeedback())
}
