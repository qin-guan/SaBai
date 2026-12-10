import type { OutboxItem } from '~/offline/outbox'
import { getPrefetchState, subscribePrefetch, type PrefetchState } from '~/offline/prefetch'
import { describeSyncWarning, STALLED_AFTER_MS } from '~/offline/syncWarning'
import {
  clearOfflineData,
  discardOutboxItem,
  downloadForOffline,
  getOfflineRuntime,
  getOfflineUser,
  lastServerContactAt,
  requeueOutboxItem,
  retryAllOutboxItems,
  subscribeOfflineUser,
  syncNow as runSyncNow,
} from '~/offline/runtime'

/**
 * Reactive view of the offline state of this device, shared by the header
 * badge and the sync page: connection, the signed-in user's queued writes and
 * the ones that need a person (conflict or rejected), other users' parked
 * writes, replay progress and offline downloads.
 */

const items = shallowRef<readonly OutboxItem[]>([])
/** Changes on sign-in/out, so own/parked are recomputed. */
const userId = ref<string | undefined>(undefined)
const replaying = ref(false)
const isOffline = ref(false)
/** The server announced a planned update that is still within its expected window. */
const updating = ref(false)
const lastSyncedAt = ref<Date | null>(null)
const prefetch = shallowRef<PrefetchState>(getPrefetchState())
/** Online, yet the user's waiting writes have not gone out for {@link STALLED_AFTER_MS}. */
const stalled = ref(false)
let stalledTimer: ReturnType<typeof setTimeout> | undefined
let bound = false

let lastSendable = 0

/**
 * Writes that could go out now (not held behind a failed one) but have not.
 * Each write that does go out restarts the clock, so a long but moving queue
 * is not called stuck.
 */
function refreshStalled() {
  const sendable = isOffline.value ? 0 : getOfflineRuntime().outbox.sendableCount()
  const progressed = sendable < lastSendable
  lastSendable = sendable
  if (sendable === 0 || progressed) {
    clearTimeout(stalledTimer)
    stalledTimer = undefined
    stalled.value = false
  }
  if (sendable > 0 && stalledTimer === undefined && !stalled.value) {
    stalledTimer = setTimeout(() => {
      stalledTimer = undefined
      stalled.value = true
    }, STALLED_AFTER_MS)
  }
}

function isOwnItem(item: OutboxItem): boolean {
  void userId.value // reactive dependency
  return import.meta.client ? getOfflineRuntime().outbox.isOwn(item) : false
}

function refreshLastSynced() {
  // "Synced" means the server was reached and none of the user's writes is waiting.
  const contact = lastServerContactAt()
  if (contact !== undefined && !items.value.some(item => item.status === 'queued' && isOwnItem(item))) {
    lastSyncedAt.value = new Date(contact)
  }
}

function bind() {
  if (bound || !import.meta.client) return
  const { outbox, connectivity } = getOfflineRuntime()
  bound = true
  const syncOutbox = () => {
    items.value = outbox.getItems()
    replaying.value = outbox.isReplaying()
    refreshLastSynced()
    refreshStalled()
  }
  syncOutbox()
  outbox.subscribe(syncOutbox)
  userId.value = getOfflineUser()?.id
  subscribeOfflineUser((user) => {
    userId.value = user?.id
    refreshStalled()
  })
  isOffline.value = connectivity.getState().offline
  updating.value = connectivity.getState().updating === true
  connectivity.subscribe((state) => {
    isOffline.value = state.offline
    updating.value = state.updating === true
    refreshLastSynced()
    refreshStalled()
  })
  subscribePrefetch((state) => {
    prefetch.value = state
    refreshLastSynced()
  })
  // Every successful request counts as contact; pick that up without an event per request.
  setInterval(refreshLastSynced, 10_000)
}

export function useSyncState() {
  bind()

  const ownItems = computed(() => items.value.filter(isOwnItem))
  const parkedItems = computed(() => items.value.filter(item => !isOwnItem(item)))
  const pendingCount = computed(() => ownItems.value.filter(item => item.status === 'queued').length)
  /** The user's writes the server refused or that conflict: they are not on the server. */
  const failedCount = computed(() => ownItems.value.filter(item => item.status !== 'queued').length)
  /** What to warn the user about right now, or null (see `offline/syncWarning.ts`). */
  const warning = computed(() => describeSyncWarning({
    offline: isOffline.value,
    pending: pendingCount.value,
    failed: failedCount.value,
    stalled: stalled.value,
    updating: updating.value,
  }))
  const attentionCount = computed(() =>
    ownItems.value.filter(item => item.status !== 'queued').length + parkedItems.value.length)

  /** Unreachable because of an announced update: expected, not a lost connection. */
  const isUpdating = computed(() => isOffline.value && updating.value)

  const statusLabel = computed(() => {
    if (attentionCount.value > 0) return `${attentionCount.value} need${attentionCount.value === 1 ? 's' : ''} attention`
    if (isUpdating.value) return 'Updating…'
    if (isOffline.value) return pendingCount.value > 0 ? `Offline · ${pendingCount.value} pending` : 'Offline'
    if (replaying.value) return 'Syncing…'
    if (pendingCount.value > 0) return `${pendingCount.value} pending`
    return 'All synced'
  })

  return {
    /** Requests are failing to reach the server (or the browser reports no network). */
    isOffline: readonly(isOffline),
    isOnline: computed(() => !isOffline.value),
    /** Offline during the window of an update the server announced; false again if it outlasts the window. */
    isUpdating,
    /** The signed-in user's writes waiting to be sent, including ones held behind a conflict. */
    pendingCount,
    /** The user's conflict + rejected writes, plus other users' parked writes: someone has to act. */
    attentionCount,
    failedCount,
    warning,
    replaying: readonly(replaying),
    /** When the server was last reached with none of the user's writes left to send. */
    lastSyncedAt: readonly(lastSyncedAt),
    /** Every outbox item (every user's), in order. */
    items: computed(() => items.value),
    /** The signed-in user's items, in the order they will be sent. */
    ownItems,
    /** Other users' items, kept until they sign in again on this device. */
    parkedItems,
    statusLabel,
    /** Offline download progress. */
    prefetch: readonly(prefetch),
    /** Checks the connection, sends queued writes and refreshes data. Resolves whether the server was reached. */
    syncNow: runSyncNow,
    downloadForOffline,
    retry: (id: string) => requeueOutboxItem(id),
    overwrite: (id: string) => requeueOutboxItem(id, { overwrite: true }),
    /** Retries every conflict and rejected item of the user, then syncs. */
    retryAll: retryAllOutboxItems,
    /**
     * Drops an item (the change is lost). Resolves whether its edit left the
     * screen at once; otherwise it goes with the next refetch from the server.
     */
    discard: (id: string) => discardOutboxItem(id),
    clearOfflineData,
  }
}
