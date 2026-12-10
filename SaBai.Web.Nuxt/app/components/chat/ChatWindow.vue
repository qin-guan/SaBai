<script setup lang="ts">
import { PhGear, PhX } from '@phosphor-icons/vue'
import { Button } from '@/components/ui/button'
import type { ChatTab } from '~/utils/chat'

/**
 * The chat window: a panel floating at the bottom right (the whole screen on
 * phones) over whatever page is open, so the page stays usable beside it.
 *
 * - **General**: the clinic conversation. Every message goes to all staff,
 *   as a push notification too (it is a broadcast).
 * - **For you**: your own notifications (new orders, new referrals), kept
 *   after the push notification is gone.
 *
 * Not a modal: it traps no focus and the app's keyboard shortcuts keep
 * working. Esc inside it closes it. `?chat=general` or `?chat=inbox` on any
 * page opens it (push notifications for broadcasts link there).
 */
const { isOpen, tab, open, close } = useChatWindow()
const { unreadCount: chatUnread } = useChatConversation()
const { unreadCount: inboxUnread } = useNotificationInbox()
const route = useRoute()
const router = useRouter()

const panel = ref<HTMLElement>()
const tabIds = { general: 'chat-tab-general', inbox: 'chat-tab-inbox' } as const
const panelId = 'chat-tabpanel'

const tabs = computed(() => [
  { value: 'general' as const, label: 'General', count: chatUnread.value },
  { value: 'inbox' as const, label: 'For you', count: inboxUnread.value },
])

watch(() => route.query.chat, (value) => {
  if (value === undefined)
    return
  const which = chatTabFromQuery(value)
  if (which)
    open(which)
  const { chat: _, ...rest } = route.query
  void router.replace({ query: rest, hash: route.hash })
}, { immediate: true })

function selectTab(value: ChatTab) {
  tab.value = value
  nextTick(() => document.getElementById(tabIds[value])?.focus())
}

function onTabKeydown(event: KeyboardEvent) {
  if (event.key === 'ArrowRight' || event.key === 'ArrowLeft' || event.key === 'Home' || event.key === 'End') {
    event.preventDefault()
    selectTab(event.key === 'ArrowLeft' || event.key === 'Home' ? 'general' : 'inbox')
  }
}

function closeAndReturnFocus() {
  close()
  nextTick(() => document.querySelector<HTMLElement>('[data-chat-launcher]')?.focus())
}

function onKeydown(event: KeyboardEvent) {
  // Esc in a menu or dialog opened from here closes that first.
  if (event.key !== 'Escape' || event.defaultPrevented || event.shiftKey)
    return
  // Stops the app's Esc ("back to the list") from also running.
  event.preventDefault()
  closeAndReturnFocus()
}

// Opening it moves focus in (the composer, or the first notification), so it can be used from the keyboard at once.
watch(isOpen, (now) => {
  if (now)
    nextTick(() => panel.value?.querySelector<HTMLElement>('[data-chat-autofocus]')?.focus())
}, { flush: 'post' })
</script>

<template>
  <Transition
    enter-active-class="transition duration-150 ease-out motion-reduce:transition-none"
    enter-from-class="translate-y-2 opacity-0"
    leave-active-class="transition duration-100 ease-in motion-reduce:transition-none"
    leave-to-class="translate-y-2 opacity-0"
  >
    <section
      v-if="isOpen"
      id="chat-window"
      ref="panel"
      aria-label="Chat and notifications"
      class="fixed z-40 flex flex-col overflow-hidden border border-border bg-card text-card-foreground shadow-xl max-sm:inset-0 max-sm:border-0 sm:right-4 sm:bottom-4 sm:h-[min(40rem,calc(100dvh-5rem))] sm:w-[26rem]"
      @keydown="onKeydown"
    >
      <header
        class="flex shrink-0 items-center gap-1 bg-chrome px-2 py-1.5 pt-[max(0.375rem,env(safe-area-inset-top))] text-chrome-foreground sm:pt-1.5"
      >
        <div role="tablist" aria-label="Chat sections" class="flex min-w-0 flex-1 gap-1" @keydown="onTabKeydown">
          <button
            v-for="t in tabs"
            :id="tabIds[t.value]"
            :key="t.value"
            type="button"
            role="tab"
            :aria-selected="tab === t.value"
            :aria-controls="panelId"
            :tabindex="tab === t.value ? 0 : -1"
            class="flex h-8 items-center gap-1.5 px-2.5 text-sm font-semibold whitespace-nowrap touch:h-11 touch:px-3"
            :class="tab === t.value ? 'bg-white text-chrome' : 'text-chrome-foreground hover:bg-chrome-hover hover:text-white'"
            @click="selectTab(t.value)"
          >
            {{ t.label }}
            <span
              v-if="t.count"
              class="h-5 min-w-5 bg-destructive px-1 text-center text-xs leading-5 font-bold text-white tabular-nums"
            >{{ t.count > 99 ? '99+' : t.count }}<span class="sr-only"> unread</span></span>
          </button>
        </div>
        <Button
          variant="ghost"
          size="icon"
          class="text-chrome-foreground hover:bg-chrome-hover hover:text-white touch:size-11"
          as-child
        >
          <NuxtLink :to="paths.account()" title="Notifications on this device" aria-label="Notifications on this device">
            <PhGear aria-hidden="true" />
          </NuxtLink>
        </Button>
        <Button
          variant="ghost"
          size="icon"
          class="text-chrome-foreground hover:bg-chrome-hover hover:text-white touch:size-11"
          aria-label="Close chat"
          title="Close (Esc)"
          @click="closeAndReturnFocus"
        >
          <PhX aria-hidden="true" />
        </Button>
      </header>

      <div
        :id="panelId"
        role="tabpanel"
        :aria-labelledby="tabIds[tab]"
        class="flex min-h-0 flex-1 flex-col"
      >
        <ChatConversation v-if="tab === 'general'" />
        <ChatInbox v-else />
      </div>
    </section>
  </Transition>
</template>
