<script setup lang="ts">
import { Button } from '@/components/ui/button'

/**
 * Offers a new build as soon as it is waiting: the person may never be idle,
 * so the Update button is always there. After a quiet spell with nothing
 * unsaved the update installs by itself, and the banner counts down to it
 * first (`usePwaUpdate`); any input cancels the countdown. Mounted inside the
 * sticky app-bar stack (and a sticky wrapper on the blank layout) so it stays
 * visible while scrolling. "Later" only hides the banner: it comes back for
 * the countdown, so the page never reloads unannounced.
 */
const { updateReady, countdownSeconds, applyUpdate } = usePwaUpdate()
const dismissed = ref(false)
const countingDown = computed(() => countdownSeconds.value !== null)
const showBanner = computed(() => updateReady.value && (countingDown.value || !dismissed.value))
</script>

<template>
  <div
    v-if="showBanner"
    class="flex flex-wrap items-center justify-between gap-2 border-b border-band-border bg-accent px-3 py-2 text-sm text-accent-foreground"
  >
    <!-- The ticking seconds stay out of the live region so they are not read out every second. -->
    <span>
      <span role="status">
        <template v-if="countingDown">A new version of Sa'Bai is ready and is about to install.</template>
        <template v-else>A new version of Sa'Bai is ready. Update now, or it installs by itself when the app is idle with nothing unsaved.</template>
      </span>
      <span v-if="countingDown">
        Updating in {{ countdownSeconds }} {{ countdownSeconds === 1 ? 'second' : 'seconds' }}. Move the mouse or tap to keep working.
      </span>
    </span>
    <div class="flex items-center gap-2">
      <Button v-if="!countingDown" size="xs" variant="outline" @click="dismissed = true">
        Later
      </Button>
      <Button size="xs" @click="applyUpdate">
        Update now
      </Button>
    </div>
  </div>
</template>
