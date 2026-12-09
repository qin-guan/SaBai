import { useMediaQuery } from '@vueuse/core'

/**
 * True on phones and small tablets (below Tailwind's `lg`, 1024px). Long
 * sections start closed there so the page's main action is on screen without
 * scrolling; they still open with a tap, and their summaries stay visible.
 */
export function useCompactScreen() {
  return useMediaQuery('(max-width: 1023px)')
}
