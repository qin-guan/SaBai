<script setup lang="ts">
import { PhChatsCircle } from '@phosphor-icons/vue'
import { Button } from '@/components/ui/button'

/**
 * App bar button that opens and closes the chat window, with the number of
 * unread messages and notifications. It lives in the app bar rather than
 * floating over the page so it never covers a form's save bar.
 */
const { isOpen, toggle } = useChatWindow()
const { unreadCount: chatUnread } = useChatConversation()
const { unreadCount: inboxUnread } = useNotificationInbox()

const total = computed(() => chatUnread.value + inboxUnread.value)
const label = computed(() =>
  total.value ? `Chat and notifications, ${total.value} unread` : 'Chat and notifications',
)
</script>

<template>
  <Button
    variant="ghost"
    size="icon"
    class="relative text-chrome-foreground hover:bg-chrome-hover hover:text-white aria-expanded:bg-chrome-hover aria-expanded:text-white touch:size-11"
    :aria-label="label"
    :aria-expanded="isOpen"
    :aria-controls="isOpen ? 'chat-window' : undefined"
    title="Chat and notifications"
    data-chat-launcher
    @click="toggle()"
  >
    <PhChatsCircle :weight="isOpen ? 'fill' : 'regular'" aria-hidden="true" />
    <span
      v-if="total"
      class="absolute -top-1 -right-1 h-5 min-w-5 bg-destructive px-1 text-center text-xs leading-5 font-bold text-white tabular-nums touch:top-0.5 touch:right-0.5"
      aria-hidden="true"
    >{{ total > 99 ? '99+' : total }}</span>
  </Button>
</template>
