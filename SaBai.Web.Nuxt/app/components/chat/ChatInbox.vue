<script setup lang="ts">
import { PhArrowUpRight, PhArrowsClockwise, PhBellSlash, PhChecks, PhNotebook } from '@phosphor-icons/vue'
import type { Component } from 'vue'
import { useMediaQuery } from '@vueuse/core'
import type { SaBaiAPIDomainStaffNotificationKindKey } from '@sabai/sdk/types'
import { Button } from '@/components/ui/button'
import type { NotificationItem } from '~/composables/useNotifications'

/**
 * Your notifications, newest first: new orders if you are a pharmacist, new
 * referrals if you are a PN. Kept on the server, so they are here even when
 * the push notification was dismissed or never reached this device.
 *
 * Opening the tab marks what it shows as read; those stay highlighted until
 * you leave the tab, so you can still see which ones are new.
 */
const {
  items,
  unreadCount,
  isLoading,
  isError: queryFailed,
  error,
  refetch,
  hasNextPage,
  fetchNextPage,
  isFetchingNextPage,
} = useNotificationInbox()
const markRead = useMarkNotificationsRead()
const { status, isChecked } = usePushNotifications()
const { close } = useChatWindow()
const isPhone = useMediaQuery('(max-width: 639px)')

const isError = computed(() => queryFailed.value && !items.value.length)

const KIND_ICONS: Record<SaBaiAPIDomainStaffNotificationKindKey, Component> = {
  order: PhNotebook,
  referral: PhArrowUpRight,
}

/** Unread when this tab showed them; still marked as new while it stays open. */
const fresh = ref(new Set<string>())

watch(items, (now) => {
  const unread = now.filter(x => !x.readAt)
  if (!unread.length)
    return
  fresh.value = new Set([...fresh.value, ...unread.map(x => x.id)])
  // Up to the newest one on screen: one that arrives meanwhile stays unread.
  markRead.mutate({ upTo: newestId(unread) })
}, { immediate: true })

function markAllRead() {
  markRead.mutate({})
}

function open(item: NotificationItem) {
  if (!item.readAt)
    markRead.mutate({ ids: [item.id] })
  if (!item.url)
    return
  // On a phone the chat covers the page, so get out of the way of where you are going.
  if (isPhone.value)
    close()
  void navigateTo(item.url)
}

function fullTime(iso: string) {
  return new Date(iso).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })
}
</script>

<template>
  <div class="flex min-h-0 flex-1 flex-col">
    <NuxtLink
      v-if="isChecked && status !== 'on'"
      :to="paths.account()"
      class="flex shrink-0 items-center gap-2 border-b border-warning-border bg-warning-subtle px-3 py-2 text-xs text-warning hover:underline touch:text-sm"
    >
      <PhBellSlash class="size-4 shrink-0" aria-hidden="true" />
      <span>Notifications are off on this device, so these only show here. <strong>Turn them on</strong></span>
    </NuxtLink>

    <div class="flex shrink-0 items-center justify-between gap-2 border-b border-border bg-stripe px-3 py-1">
      <p class="text-xs text-muted-foreground touch:text-sm">
        {{ unreadCount ? `${unreadCount} unread` : 'All read' }}
      </p>
      <Button
        variant="ghost"
        size="sm"
        :disabled="!unreadCount || markRead.isPending.value"
        @click="markAllRead"
      >
        <PhChecks aria-hidden="true" /> Mark all read
      </Button>
    </div>

    <div class="min-h-0 flex-1 overflow-y-auto overscroll-contain">
      <StateMessage v-if="isLoading && !items.length" kind="loading" message="Loading notifications…" />
      <div v-else-if="isError" class="flex flex-col items-center gap-2 py-6">
        <StateMessage kind="error" :message="describeLoadError(error, 'Couldn\'t load your notifications.')" />
        <Button variant="outline" size="sm" @click="() => refetch()">
          <PhArrowsClockwise aria-hidden="true" /> Try again
        </Button>
      </div>
      <p v-else-if="!items.length" class="px-4 py-10 text-center text-sm text-muted-foreground">
        Nothing for you yet. New orders (for pharmacists) and new referrals (for PNs) show up here.
      </p>

      <ul v-else class="divide-y divide-border">
        <li v-for="(item, i) in items" :key="item.id">
          <button
            type="button"
            class="flex w-full items-start gap-2.5 px-3 py-2.5 text-left hover:bg-accent focus-visible:bg-accent focus-visible:outline-none touch:py-3"
            :class="(fresh.has(item.id) || !item.readAt) && 'bg-band'"
            :data-chat-autofocus="i === 0 ? '' : undefined"
            @click="open(item)"
          >
            <component
              :is="KIND_ICONS[item.kind] ?? PhNotebook"
              class="mt-0.5 size-5 shrink-0 text-chrome"
              aria-hidden="true"
            />
            <span class="flex min-w-0 flex-1 flex-col gap-0.5">
              <span class="flex items-baseline gap-2">
                <span class="min-w-0 flex-1 truncate text-sm font-semibold text-foreground">
                  <span v-if="fresh.has(item.id) || !item.readAt" class="sr-only">New: </span>{{ item.title }}
                </span>
                <time
                  :datetime="item.createdAt"
                  :title="fullTime(item.createdAt)"
                  class="shrink-0 text-[11px] text-muted-foreground tabular-nums touch:text-xs"
                >{{ shortTimeAgo(item.createdAt) }}</time>
              </span>
              <span v-if="item.body" class="line-clamp-2 text-xs text-muted-foreground touch:text-sm">{{ item.body }}</span>
            </span>
            <span
              v-if="fresh.has(item.id) || !item.readAt"
              class="mt-1.5 size-2 shrink-0 bg-destructive"
              aria-hidden="true"
            />
          </button>
        </li>
      </ul>

      <div v-if="hasNextPage" class="flex justify-center p-3">
        <Button variant="outline" size="sm" :disabled="isFetchingNextPage" @click="() => fetchNextPage()">
          {{ isFetchingNextPage ? 'Loading…' : 'Show older' }}
        </Button>
      </div>
    </div>
  </div>
</template>
