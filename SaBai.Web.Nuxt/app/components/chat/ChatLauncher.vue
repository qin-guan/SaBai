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
      class="absolute top-0.5 right-0.5 h-4 min-w-4 bg-destructive px-1 text-[10px] leading-4 font-bold text-white tabular-nums touch:top-1.5 touch:right-1.5"
      aria-hidden="true"
    >{{ total > 99 ? '99+' : total }}</span>
  </Button>
</template>
