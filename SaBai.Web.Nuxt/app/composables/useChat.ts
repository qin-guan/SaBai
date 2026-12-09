import { useStorage } from '@vueuse/core'
import type { ChatBroadcast, ChatTab } from '~/utils/chat'

/**
 * Whether the chat window is open and which tab it shows. One state for the
 * whole app, so the app bar button, the live stream (which skips the toast
 * for a broadcast the open chat already shows) and `?chat=` links agree.
 */
export function useChatWindow() {
  const isOpen = useState('chat-open', () => false)
  const tab = useState<ChatTab>('chat-tab', () => 'general')

  function open(which?: ChatTab) {
    if (which)
      tab.value = which
    isOpen.value = true
  }

  function close() {
    isOpen.value = false
  }

  function toggle() {
    isOpen.value = !isOpen.value
  }

  /** True while the conversation itself is on screen. */
  const showsConversation = computed(() => isOpen.value && tab.value === 'general')

  return { isOpen, tab, open, close, toggle, showsConversation }
}

/**
 * The clinic conversation (published broadcasts, plus your own that failed to
 * send) and how many messages from others arrived since you last looked.
 * "Last looked" is kept per user on this device.
 */
export function useChatConversation() {
  const { data: broadcasts, ...query } = useBroadcastsList()
  const { user } = useCurrentUser()

  const isOwn = (item: ChatBroadcast) => isOwnChatMessage(item, user.value)

  // Per user, so someone signing in on a shared tablet starts from their own place.
  const seenKey = computed(() => user.value?.id ?? 'anonymous')
  const seen = useStorage<Record<string, string>>('sabai.chat.lastSeen', {})
  const lastSeenId = computed(() => seen.value[seenKey.value])

  const items = computed(() => broadcasts.value ?? [])
  const unreadCount = computed(() => unreadChatCount(items.value, lastSeenId.value, isOwn))

  /** Everything loaded so far counts as seen. */
  function markSeen() {
    const newest = newestId(items.value)
    if (newest && newest !== lastSeenId.value)
      seen.value = { ...seen.value, [seenKey.value]: newest }
  }

  // A device that never opened the chat starts with the history already seen,
  // so only messages sent from now on count as new.
  watch([items, seenKey], () => {
    if (user.value && items.value.length && !lastSeenId.value)
      markSeen()
  }, { immediate: true })

  return { ...query, items, isOwn, unreadCount, markSeen }
}
