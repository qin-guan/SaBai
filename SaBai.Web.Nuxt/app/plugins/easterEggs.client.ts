import { toast } from 'vue-sonner'
import { isTypingTarget } from '~/composables/useShortcuts'
import {
  CONSOLE_GREETING,
  createSequenceMatcher,
  KONAMI_SEQUENCE,
  toggleNyanForced,
} from '~/utils/easterEggs'

/**
 * Client-only whimsy: a polite console hello, and the Konami code toggles
 * always-on Nyan Cat for this tab session (see QueryLoadingBar).
 */
export default defineNuxtPlugin({
  name: 'sabai:easter-eggs',
  setup() {
    console.info(`%c${CONSOLE_GREETING}`, 'color:#1e3a5f;font-weight:600')

    const matchKonami = createSequenceMatcher(KONAMI_SEQUENCE)

    function onKeydown(event: KeyboardEvent) {
      if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey)
        return
      if (isTypingTarget(event.target))
        return
      if (!matchKonami(event.key))
        return

      const on = toggleNyanForced()
      toast.message(on ? 'Nyan mode on for this session.' : 'Nyan mode off.', {
        duration: 2800,
      })
    }

    window.addEventListener('keydown', onKeydown)
  },
})
