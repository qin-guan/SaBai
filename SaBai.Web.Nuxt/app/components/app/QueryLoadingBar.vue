<script setup lang="ts">
import { useIsFetching } from '@tanstack/vue-query'

/**
 * A thin bar along the top edge while data is being fetched (first loads and
 * background refreshes alike). It appears only when a fetch takes longer than
 * a moment, so quick refreshes don't flicker, and is decorative: every list
 * has its own loading message, so it is hidden from assistive tech.
 *
 * About one in ten appearances swaps the sky-blue slide for the plugin
 * Nyan Cat sprite (native 32×32) on a JetBrains-style seven-band streak.
 * Completing the Konami code forces the cat for the rest of the tab session.
 */
const SHOW_AFTER_MS = 250
const NYAN_CHANCE = 1 / 10

const fetching = useIsFetching()
const visible = ref(false)
const nyan = ref(false)
let timer: ReturnType<typeof setTimeout> | undefined

watch(() => fetching.value > 0, (busy) => {
  clearTimeout(timer)
  if (busy) {
    nyan.value = isNyanForced() || Math.random() < NYAN_CHANCE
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
    class="query-loading-bar pointer-events-none fixed inset-x-0 z-[70] overflow-visible transition-[height,opacity,top] duration-200"
    :class="[
      visible ? 'opacity-100' : 'opacity-0',
      visible && nyan ? 'query-loading-bar--nyan top-[7px] h-[7px]' : 'top-0 h-0.5',
    ]"
    :data-loading="visible || undefined"
    :data-nyan="nyan || undefined"
    data-query-loading-bar
  >
    <div
      v-if="visible && nyan"
      class="query-loading-nyan-track absolute inset-0"
    />
    <template v-if="visible">
      <div
        v-if="nyan"
        class="query-loading-nyan-slide absolute inset-y-0 left-0 w-[38%] max-w-sm overflow-visible"
      >
        <div class="query-loading-nyan-trail absolute inset-y-0 inset-x-0 min-w-0 pe-4" />
        <img
          src="/nyan-cat.png"
          alt=""
          width="32"
          height="32"
          class="query-loading-nyan-cat"
          draggable="false"
        >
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

/*
 * The streak is capped at max-w-sm, so a travel distance measured in its own
 * width stops short on wide screens. Travel the bar's full width instead
 * (plus the half cat that overhangs the leading edge), at a calm, even pace.
 */
.query-loading-nyan-slide {
  animation: query-loading-nyan-fly 2.8s linear infinite;
}

/* Muted track under the rainbow wedge (NyanProgressBar inactive chrome). */
.query-loading-nyan-track {
  background: rgb(165 165 165 / 22%);
}

/*
 * Seven equal discrete bands — same colours and stops as
 * batya239/NyanProgressBar (java.awt RED → ORANGE → YELLOW → GREEN → cyan → blue → #5a009d).
 * 7px height gives one physical pixel per band at 1×.
 */
.query-loading-nyan-trail {
  border-radius: 9999px;
  background: linear-gradient(
    to bottom,
    #ff0000 0%,
    #ff0000 14.285714%,
    #ffc800 14.285714%,
    #ffc800 28.571429%,
    #ffff00 28.571429%,
    #ffff00 42.857143%,
    #00ff00 42.857143%,
    #00ff00 57.142857%,
    #00ffff 57.142857%,
    #00ffff 71.428571%,
    #0000ff 71.428571%,
    #0000ff 85.714286%,
    #5a009d 85.714286%,
    #5a009d 100%
  );
  box-shadow:
    inset 0 1px 0 rgb(255 255 255 / 35%),
    0 0 0 1px rgb(0 0 0 / 6%);
}

/*
 * Native 32×32 asset — no downscale (scaling pixels looks wrong). The cat's
 * body fills rows 6–24 of the sprite, so -12px puts its middle on the 7px
 * stripe and the rainbow streams out from behind it; the bar sits 7px down
 * in this mode so the cat is not clipped by the top of the viewport.
 */
.query-loading-nyan-cat {
  position: absolute;
  top: -12px;
  inset-inline-end: 0;
  width: 32px;
  height: 32px;
  max-width: none;
  translate: 50% 0;
  image-rendering: pixelated;
}

@keyframes query-loading-slide {
  from {
    transform: translateX(-100%);
  }
  to {
    transform: translateX(300%);
  }
}

@keyframes query-loading-nyan-fly {
  from {
    left: 0;
    transform: translateX(calc(-100% - 16px));
  }
  to {
    left: 100%;
    transform: translateX(0);
  }
}

@media (prefers-reduced-motion: reduce) {
  .query-loading-bar-fill,
  .query-loading-nyan-slide {
    left: 0;
    width: 100%;
    max-width: none;
    animation: none;
    opacity: 0.7;
  }

  .query-loading-nyan-slide {
    inset-inline: 0;
    width: auto;
    max-width: none;
  }

  .query-loading-nyan-trail {
    inset-inline-end: 2.25rem;
  }

  .query-loading-nyan-cat {
    inset-inline-end: 2.25rem;
    translate: 50% 0;
  }
}
</style>