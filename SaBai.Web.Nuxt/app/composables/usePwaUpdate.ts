import { useIdle } from '@vueuse/core'

/** True once a waiting update could not be installed by itself: the banner offers it. */
const needsPrompt = ref(false)
let started = false

/**
 * The waiting PWA update. `startAutoUpdate` (called once, from the plugin)
 * installs it when the person is idle with nothing unsaved; `needsPrompt` is
 * true while that is not possible, and `applyUpdate` installs it on request.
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
    const { idle } = useIdle(UPDATE_IDLE_MS)
    let waitingSince = 0
    let timer: ReturnType<typeof setInterval> | undefined
    let applying = false

    function consider() {
      if (!updateReady.value || applying)
        return
      const decision = decideUpdate({
        pending: hasPendingWork(),
        idle: idle.value,
        hidden: document.visibilityState === 'hidden',
        waitedMs: Date.now() - waitingSince,
      })
      needsPrompt.value = decision === 'prompt'
      if (decision !== 'apply')
        return
      applying = true
      // If the reload does not happen (the worker never took over), fall back to the button.
      applyUpdate().catch(() => {}).finally(() => {
        setTimeout(() => {
          applying = false
          needsPrompt.value = true
        }, UPDATE_CHECK_MS)
      })
    }

    watch(updateReady, (ready) => {
      clearInterval(timer)
      timer = undefined
      if (!ready) {
        needsPrompt.value = false
        return
      }
      waitingSince = Date.now()
      consider()
      timer = setInterval(consider, UPDATE_CHECK_MS)
    }, { immediate: true })
    // Going idle or to the background is the moment to install: don't wait for the next tick.
    watch(idle, consider)
    document.addEventListener('visibilitychange', consider)
  }

  return { updateReady, needsPrompt: readonly(needsPrompt), applyUpdate, startAutoUpdate }
}
