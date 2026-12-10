<script setup lang="ts">
import { useIsFetching } from '@tanstack/vue-query'

/**
 * A thin bar along the top edge while data is being fetched (first loads and
 * background refreshes alike). It appears only when a fetch takes longer than
 * a moment, so quick refreshes don't flicker, and is decorative: every list
 * has its own loading message, so it is hidden from assistive tech.
 *
 * About one in three appearances rolls a rainbow fill instead of the usual
 * sky blue — pure whimsy, no behaviour change.
 */
const SHOW_AFTER_MS = 250
const RAINBOW_CHANCE = 1 / 3

const fetching = useIsFetching()
const visible = ref(false)
const rainbow = ref(false)
let timer: ReturnType<typeof setTimeout> | undefined

watch(() => fetching.value > 0, (busy) => {
  clearTimeout(timer)
  if (busy) {
    // Pick the look when a fetch starts so the fill colour is ready when shown.
    rainbow.value = Math.random() < RAINBOW_CHANCE
    timer = setTimeout(() => (visible.value = true), SHOW_AFTER_MS)
  }
  else {
    visible.value = false
  }
}, { immediate: true })

onBeforeUnmount(() => clearTimeout(timer))
</script>

<template>
  <div
    aria-hidden="true"
    class="query-loading-bar pointer-events-none fixed inset-x-0 top-0 z-[70] h-0.5 overflow-hidden transition-opacity duration-200"
    :class="visible ? 'opacity-100' : 'opacity-0'"
    :data-loading="visible || undefined"
    :data-rainbow="rainbow || undefined"
    data-query-loading-bar
  >
    <div
      v-if="visible"
      class="query-loading-bar-fill h-full w-1/3"
      :class="rainbow ? 'query-loading-bar-fill--rainbow' : 'bg-sky-400'"
    />
  </div>
</template>

<style scoped>
.query-loading-bar-fill {
  animation: query-loading-slide 1.2s ease-in-out infinite;
}

.query-loading-bar-fill--rainbow {
  background: linear-gradient(
    90deg,
    #ff0000,
    #ff7a00,
    #ffd400,
    #22c55e,
    #0ea5e9,
    #6366f1,
    #a855f7,
    #ff0000
  );
  background-size: 200% 100%;
  animation:
    query-loading-slide 1.2s ease-in-out infinite,
    query-loading-rainbow 1.5s linear infinite;
}

@keyframes query-loading-slide {
  from {
    transform: translateX(-100%);
  }
  to {
    transform: translateX(300%);
  }
}

@keyframes query-loading-rainbow {
  from {
    background-position: 0% 50%;
  }
  to {
    background-position: 200% 50%;
  }
}

/* No sliding for people who ask for less motion: a still, full-width line instead. */
@media (prefers-reduced-motion: reduce) {
  .query-loading-bar-fill {
    width: 100%;
    animation: none;
    opacity: 0.7;
  }

  .query-loading-bar-fill--rainbow {
    background-position: 0% 50%;
  }
}
</style>
