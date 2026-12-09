import { useInfiniteQuery, useMutation, useQueryClient, type InfiniteData } from '@tanstack/vue-query'
import {
  saBaiAPIEndpointsNotificationsListGetEndpoint,
  saBaiAPIEndpointsNotificationsReadPostEndpoint,
} from '@sabai/sdk/clients'
import type {
  SaBaiAPIEndpointsNotificationsListGetNotificationItem,
  SaBaiAPIEndpointsNotificationsListGetResponse,
} from '@sabai/sdk/types'

export type NotificationItem = SaBaiAPIEndpointsNotificationsListGetNotificationItem
type NotificationPage = SaBaiAPIEndpointsNotificationsListGetResponse

const PAGE_SIZE = 50

/**
 * The signed-in user's notifications (new orders for pharmacists, new
 * referrals for PNs…), newest first, a page at a time. Kept by the server
 * whether or not the push notification reached a device. Reloaded when the
 * live stream says someone got a notification.
 */
export function useNotificationInbox() {
  const query = useInfiniteQuery({
    queryKey: queryKeys.notifications(),
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam, signal }) =>
      saBaiAPIEndpointsNotificationsListGetEndpoint({
        ...apiConfig,
        signal,
        query: { before: pageParam, limit: PAGE_SIZE },
      }).unwrap(),
    getNextPageParam: last => (last.hasMore ? last.items.at(-1)?.id : undefined),
  })

  const items = computed(() => query.data.value?.pages.flatMap(page => page.items) ?? [])
  /** Counted by the server over every notification, not only the pages loaded. */
  const unreadCount = computed(() => query.data.value?.pages[0]?.unreadCount ?? 0)

  return { ...query, items, unreadCount }
}

export interface MarkReadInput {
  /** Only these notifications. */
  ids?: string[]
  /** Every notification up to and including this one (all of them when neither is given). */
  upTo?: string
}

/** Marks notifications read, updating the inbox (and the unread badge) at once. */
export function useMarkNotificationsRead() {
  const queryClient = useQueryClient()
  const key = queryKeys.notifications()

  return useMutation({
    mutationFn: (input: MarkReadInput) =>
      saBaiAPIEndpointsNotificationsReadPostEndpoint({
        ...apiConfig,
        body: { ids: input.ids, upTo: input.upTo },
        throwOnError: true,
      }).unwrap(),
    onMutate: async (input) => {
      await queryClient.cancelQueries({ queryKey: key })
      const previous = queryClient.getQueryData<InfiniteData<NotificationPage>>(key)
      if (!previous)
        return { previous }

      const now = new Date().toISOString()
      const ids = input.ids ? new Set(input.ids) : undefined
      const matches = (item: NotificationItem) =>
        ids ? ids.has(item.id) : !input.upTo || item.id <= input.upTo
      let marked = 0
      const pages = previous.pages.map(page => ({
        ...page,
        items: page.items.map((item) => {
          if (item.readAt || !matches(item))
            return item
          marked++
          return { ...item, readAt: now }
        }),
      }))
      // Marking everything clears the count even for pages not loaded yet.
      const everything = !ids && !input.upTo
      queryClient.setQueryData<InfiniteData<NotificationPage>>(key, {
        ...previous,
        pages: pages.map((page, i) => i === 0
          ? { ...page, unreadCount: everything ? 0 : Math.max(0, page.unreadCount - marked) }
          : page),
      })
      return { previous }
    },
    onError: (_error, _input, context) => {
      if (context?.previous)
        queryClient.setQueryData(key, context.previous)
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: key }),
  })
}
