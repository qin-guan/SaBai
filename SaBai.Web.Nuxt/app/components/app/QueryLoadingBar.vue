<script setup lang="ts">
import { useIsFetching } from '@tanstack/vue-query'

/**
 * A thin bar along the top edge while data is being fetched (first loads and
 * background refreshes alike). It appears only when a fetch takes longer than
 * a moment, so quick refreshes don't flicker, and is decorative: every list
 * has its own loading message, so it is hidden from assistive tech.
 *
 * About one in three appearances swaps the sky-blue slide for a pixel Nyan
 * Cat flying back and forth with a rainbow trail — JetBrains-plugin whimsy,
 * no behaviour change.
 */
const SHOW_AFTER_MS = 250
const NYAN_CHANCE = 1 / 3

const fetching = useIsFetching()
const visible = ref(false)
const nyan = ref(false)
let timer: ReturnType<typeof setTimeout> | undefined

watch(() => fetching.value > 0, (busy) => {
  clearTimeout(timer)
  if (busy) {
    // Pick the look when a fetch starts so the fill is ready when shown.
    nyan.value = Math.random() < NYAN_CHANCE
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
    class="query-loading-bar pointer-events-none fixed inset-x-0 top-0 z-[70] transition-opacity duration-200"
    :class="[
      visible ? 'opacity-100' : 'opacity-0',
      nyan ? 'query-loading-bar--nyan h-5 overflow-visible' : 'h-0.5 overflow-hidden',
    ]"
    :data-loading="visible || undefined"
    :data-nyan="nyan || undefined"
    data-query-loading-bar
  >
    <template v-if="visible">
      <div
        v-if="nyan"
        class="query-loading-nyan relative h-full w-full"
      >
        <!--
          Flyer holds trail + cat as one unit. The trail sits behind the cat;
          flipping the flyer on the return trip keeps the rainbow trailing.
        -->
        <div class="query-loading-nyan-flyer absolute top-1/2 flex h-5 -translate-y-1/2 items-center">
          <div class="query-loading-nyan-trail h-2.5 w-28 shrink-0" />
          <div class="query-loading-nyan-cat h-5 w-8 shrink-0">
            <!-- Pixel Nyan Cat (pop-tart body + grey cat), crisp at tiny size. -->
            <svg
              class="h-full w-full"
              viewBox="0 0 32 20"
              xmlns="http://www.w3.org/2000/svg"
              shape-rendering="crispEdges"
            >
              <!-- Tail -->
              <rect x="1" y="8" width="2" height="2" fill="#999" />
              <rect x="2" y="9" width="2" height="2" fill="#999" />
              <rect x="3" y="10" width="2" height="2" fill="#bbb" />
              <!-- Pop-tart crust -->
              <rect x="5" y="5" width="16" height="10" fill="#f6c9a0" />
              <!-- Frosting -->
              <rect x="6" y="6" width="14" height="8" fill="#ff9ec8" />
              <!-- Sprinkles -->
              <rect x="8" y="7" width="1" height="1" fill="#6ec6ff" />
              <rect x="11" y="8" width="1" height="1" fill="#ff6b6b" />
              <rect x="14" y="7" width="1" height="1" fill="#ffe66d" />
              <rect x="17" y="9" width="1" height="1" fill="#7be38a" />
              <rect x="9" y="11" width="1" height="1" fill="#b28bff" />
              <rect x="13" y="10" width="1" height="1" fill="#6ec6ff" />
              <rect x="16" y="12" width="1" height="1" fill="#ff6b6b" />
              <!-- Legs -->
              <rect x="7" y="15" width="2" height="3" fill="#999" />
              <rect x="10" y="15" width="2" height="3" fill="#999" />
              <rect x="15" y="15" width="2" height="3" fill="#999" />
              <rect x="18" y="15" width="2" height="3" fill="#999" />
              <!-- Head -->
              <rect x="20" y="6" width="9" height="8" fill="#999" />
              <!-- Ears -->
              <rect x="20" y="4" width="2" height="2" fill="#999" />
              <rect x="27" y="4" width="2" height="2" fill="#999" />
              <!-- Cheeks -->
              <rect x="21" y="10" width="2" height="1" fill="#ff8fab" />
              <rect x="26" y="10" width="2" height="1" fill="#ff8fab" />
              <!-- Eyes -->
              <rect x="22" y="8" width="2" height="2" fill="#222" />
              <rect x="26" y="8" width="2" height="2" fill="#222" />
              <rect x="23" y="8" width="1" height="1" fill="#fff" />
              <rect x="27" y="8" width="1" height="1" fill="#fff" />
              <!-- Nose / mouth -->
              <rect x="24" y="10" width="2" height="1" fill="#555" />
              <rect x="23" y="11" width="1" height="1" fill="#555" />
              <rect x="26" y="11" width="1" height="1" fill="#555" />
            </svg>
          </div>
        </div>
      </div>
      <div
        v-else
        class="query-loading-bar-fill h-full w-1/3 bg-sky-400"
      />
    </template>
  </div>
</template>

<style scoped>
.query-loading-bar-fill {
  animation: query-loading-slide 1.2s ease-in-out infinite;
}

/* Classic Nyan rainbow: discrete vertical bands, like the JetBrains plugin. */
.query-loading-nyan-trail {
  background: linear-gradient(
    to bottom,
    #ff0000 0%,
    #ff0000 14.28%,
    #ff9900 14.28%,
    #ff9900 28.56%,
    #ffff00 28.56%,
    #ffff00 42.84%,
    #33ff00 42.84%,
    #33ff00 57.12%,
    #00ffff 57.12%,
    #00ffff 71.4%,
    #0000ff 71.4%,
    #0000ff 85.68%,
    #5a009d 85.68%,
    #5a009d 100%
  );
  box-shadow: 0 0 0 1px rgb(0 0 0 / 8%);
}

.query-loading-nyan-cat {
  image-rendering: pixelated;
  filter: drop-shadow(0 1px 0 rgb(0 0 0 / 25%));
}

.query-loading-nyan-flyer {
  /* Flyer width ≈ trail (7rem) + cat (2rem). Animate the cat's nose tip across. */
  --flyer-w: 9rem;
  width: var(--flyer-w);
  animation: query-loading-nyan-fly 2.4s linear infinite;
}

@keyframes query-loading-slide {
  from {
    transform: translateX(-100%);
  }
  to {
    transform: translateX(300%);
  }
}

/* Fly left→right, flip (so the trail stays behind), then right→left. */
@keyframes query-loading-nyan-fly {
  0% {
    left: 0;
    transform: translate(calc(var(--flyer-w) * -1), -50%) scaleX(1);
  }
  49% {
    left: 100%;
    transform: translate(0, -50%) scaleX(1);
  }
  50% {
    left: 100%;
    transform: translate(0, -50%) scaleX(-1);
  }
  99% {
    left: 0;
    transform: translate(calc(var(--flyer-w) * -1), -50%) scaleX(-1);
  }
  100% {
    left: 0;
    transform: translate(calc(var(--flyer-w) * -1), -50%) scaleX(1);
  }
}

/* No flying for people who ask for less motion: a still rainbow with a parked cat. */
@media (prefers-reduced-motion: reduce) {
  .query-loading-bar-fill {
    width: 100%;
    animation: none;
    opacity: 0.7;
  }

  .query-loading-nyan-flyer {
    left: 50%;
    animation: none;
    transform: translate(-50%, -50%);
  }
}
</style>
