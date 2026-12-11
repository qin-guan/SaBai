import { useIdle } from '@vueuse/core'

/** Seconds until the waiting update installs by itself; null while no countdown is running. */
const countdownSeconds = ref<number | null>(null)
let started = false

/**
 * The waiting PWA update. The banner offers it as soon as `updateReady` is
 * true and `applyUpdate` installs it on request. `startAutoUpdate` (called
 * once, from the plugin) installs it without being asked after a quiet spell
 * and a countdown (see utils/pwaAutoUpdate.ts); `countdownSeconds` is that
 * countdown.
 */
export function usePwaUpdate() {
  const { $pwa } = useNuxtApp()
  const updateReady = computed(() => Boolean($pwa?.needRefresh))

  /** Activates the new service worker and reloads the page. */
  async function applyUpdate() {
    await $pwa?.updateServiceWorker?.(true)
  }

  function startAutoUpdate() {
    if (started || !import.meta.client)
      return
    started = true
    // Only `lastActive` is used; the quiet spell is measured here because unsaved work resets it too.
    const { lastActive } = useIdle(UPDATE_IDLE_MS)
    /** The quiet spell cannot have begun before this (unsaved work seen, or a restart). */
    let quietFloor = 0
    let lastTick = Date.now()
    let timer: ReturnType<typeof setInterval> | undefined
    let applying = false

    function consider() {
      if (!updateReady.value || applying)
        return
      const now = Date.now()
      // The timer stood still while the screen was on show (the device slept):
      // don't reload the moment the person comes back, start the quiet spell over.
      if (now - lastTick > 5 * UPDATE_CHECK_MS && document.visibilityState === 'visible')
        quietFloor = now
      lastTick = now

      const pending = hasPendingWork()
      if (pending)
        quietFloor = now
      const decision = decideUpdate({ pending, quietMs: now - Math.max(lastActive.value, quietFloor) })
      countdownSeconds.value = decision.action === 'countdown' ? decision.secondsLeft : null
      if (decision.action !== 'apply')
        return
      applying = true
      // If the reload does not happen (the worker never took over), go back to
      // offering the button and try again after another quiet spell.
      applyUpdate().catch(() => {}).finally(() => {
        setTimeout(() => {
          applying = false
          quietFloor = Date.now()
        }, 5 * UPDATE_CHECK_MS)
      })
    }

    watch(updateReady, (ready) => {
      clearInterval(timer)
      timer = undefined
      countdownSeconds.value = null
      if (!ready)
        return
      lastTick = Date.now()
      consider()
      timer = setInterval(consider, UPDATE_CHECK_MS)
    }, { immediate: true })
    // Input cancels the countdown at once, not at the next tick.
    watch(lastActive, consider)
  }

  return { updateReady, countdownSeconds: readonly(countdownSeconds), applyUpdate, startAutoUpdate }
}
