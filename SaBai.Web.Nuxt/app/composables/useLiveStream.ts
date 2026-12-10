import { useQueryClient } from '@tanstack/vue-query'
import { toast } from 'vue-sonner'
import type { BroadcastItem } from '~/composables/useBroadcasts'
import { createLiveRefresh } from '~/offline/liveRefresh'
import { getOfflineRuntime } from '~/offline/runtime'
import { parseShutdownNotice } from '~/offline/shutdownNotice'

/** Away (app in the background, tablet asleep) for at least this long: reload what is on screen on return. */
const AWAY_RELOAD_AFTER_MS = 10_000
/** While the stream is down, what is on screen is reloaded this often instead (and the stream reopened). */
const FALLBACK_RELOAD_MS = 60_000
/** Never reloaded by a catch-up: a face search is a one-off question, not a list that goes stale. */
const NO_CATCH_UP = new Set(['patient-face-search'])

/**
 * Keeps the open screen up to date without a manual reload, and shows clinic
 * broadcasts, from one server-sent event stream (`/live/stream`):
 *
 * - `change`: someone saved something. The lists on screen that show that
 *   area of data are refetched (see `offline/liveRefresh`); others are marked
 *   stale and refetch when next opened.
 * - `broadcast`: a message in the clinic chat. Shown as a toast that stays
 *   until dismissed (with a button to open the chat), unless the chat is open.
 * - `shutdown`: the last event before the API goes down for an update. The
 *   connectivity layer is told to expect the downtime (so being offline is
 *   shown calmly, and recovery is probed for every few seconds), and the
 *   stream is reopened as soon as the server is reachable again.
 *
 * Events sent while the stream was down are not replayed, so everything on
 * screen is refetched when the stream reopens, when the app comes back to the
 * foreground after a while (an installed app is suspended in the background),
 * and once a minute for as long as the stream cannot be opened.
 *
 * A form being edited is safe: a refetch that brings back the same data
 * changes nothing, and unsaved input is kept by the form's draft.
 */
export function useLiveStream() {
  const queryClient = useQueryClient()
  let source: EventSource | undefined
  let seenBroadcast: string | undefined
  let opened = false
  let hiddenAt: number | undefined
  let fallback: ReturnType<typeof setInterval> | undefined
  let wasOfflineBefore = false
  let unsubscribeConnectivity: (() => void) | undefined

  const refresh = createLiveRefresh({
    reload: root => void queryClient.invalidateQueries({ queryKey: [...root], refetchType: 'active' }),
    reloadAll: () => void queryClient.invalidateQueries({
      refetchType: 'active',
      predicate: query => !NO_CATCH_UP.has(String(query.queryKey[0])),
    }),
  })

  const chat = useChatWindow()

  function showBroadcast(broadcast: BroadcastItem) {
    // The open chat shows it already (and reads it out).
    if (chat.showsConversation.value)
      return
    // Stays until dismissed (the toast has a close button), so it can't be missed by someone busy with a patient.
    const sender = chatSenderLabel(broadcast)
    const body = broadcast.body.trim()
    const options = {
      id: `broadcast-${broadcast.id}`,
      description: body ? `${sender}: ${body}` : `From ${sender}`,
      duration: Infinity,
      action: { label: 'Open chat', onClick: () => chat.open('general') },
    }
    if (broadcast.severity === 'critical')
      toast.error(broadcast.title, options)
    else if (broadcast.severity === 'warning')
      toast.warning(broadcast.title, options)
    else
      toast.info(broadcast.title, options)
  }

  function onBroadcast(event: MessageEvent<string>) {
    let broadcast: BroadcastItem
    try {
      broadcast = JSON.parse(event.data) as BroadcastItem
    }
    catch {
      return
    }
    if (broadcast.id === seenBroadcast)
      return
    seenBroadcast = broadcast.id
    showBroadcast(broadcast)
    queryClient.invalidateQueries({ queryKey: queryKeys.broadcasts() })
  }

  function onChange(event: MessageEvent<string>) {
    try {
      const areas = (JSON.parse(event.data) as { areas?: unknown }).areas
      if (Array.isArray(areas))
        refresh.notify(areas.filter((area): area is string => typeof area === 'string'))
    }
    catch {
      // Not a notice this version understands.
    }
  }

  function onShutdown(event: MessageEvent<string>) {
    getOfflineRuntime().connectivity.expectDowntime(parseShutdownNotice(event.data))
  }

  function onOpen() {
    // Reopened after a drop: whatever was saved meanwhile was not announced.
    if (opened)
      refresh.catchUp()
    opened = true
  }

  function connect() {
    if (typeof EventSource === 'undefined')
      return
    source?.close()
    source = new EventSource(`${apiConfig.baseURL}/live/stream`, { withCredentials: true })
    source.addEventListener('broadcast', onBroadcast as EventListener)
    source.addEventListener('change', onChange as EventListener)
    source.addEventListener('shutdown', onShutdown as EventListener)
    source.addEventListener('open', onOpen)
  }

  /**
   * The proxy answers 502/503 while the API is down, which closes the
   * EventSource for good (the browser only retries a dropped connection). So
   * when the server is reachable again, reopen at once rather than at the next
   * fallback tick; `onOpen` then reloads what is on screen.
   */
  function onConnectivityChange(state: { offline: boolean }) {
    const wasOffline = wasOfflineBefore
    wasOfflineBefore = state.offline
    if (wasOffline && !state.offline && source?.readyState !== 1)
      connect()
  }

  function onVisibilityChange() {
    if (document.visibilityState === 'hidden') {
      hiddenAt = Date.now()
      return
    }
    const away = hiddenAt === undefined ? 0 : Date.now() - hiddenAt
    hiddenAt = undefined
    if (away >= AWAY_RELOAD_AFTER_MS)
      refresh.catchUp()
  }

  /** The stream is not delivering (never opened, gave up, or not supported): poll in its place. */
  function onFallbackTick() {
    if (document.visibilityState !== 'visible' || source?.readyState === 1)
      return
    refresh.catchUp()
    // The browser retries by itself unless the server refused the connection outright.
    if (!source || source.readyState === 2)
      connect()
  }

  onMounted(() => {
    connect()
    const { connectivity } = getOfflineRuntime()
    wasOfflineBefore = connectivity.getState().offline
    unsubscribeConnectivity = connectivity.subscribe(onConnectivityChange)
    document.addEventListener('visibilitychange', onVisibilityChange)
    fallback = setInterval(onFallbackTick, FALLBACK_RELOAD_MS)
  })

  onBeforeUnmount(() => {
    source?.close()
    unsubscribeConnectivity?.()
    document.removeEventListener('visibilitychange', onVisibilityChange)
    clearInterval(fallback)
    refresh.dispose()
  })
}
