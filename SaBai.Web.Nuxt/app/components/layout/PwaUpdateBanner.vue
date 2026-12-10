<script setup lang="ts">
import { Button } from '@/components/ui/button'

/**
 * Offers a reload when a new service-worker build is waiting. Mounted inside
 * the sticky app-bar stack (and a sticky wrapper on the blank layout) so it
 * stays visible while scrolling; dismissing or reloading clears it.
 */
const { $pwa } = useNuxtApp()
const dismissed = ref(false)
const showBanner = computed(() => Boolean($pwa?.needRefresh) && !dismissed.value)

async function applyUpdate() {
  await $pwa?.updateServiceWorker?.(true)
}
</script>

<template>
  <div
    v-if="showBanner"
    role="status"
    class="flex flex-wrap items-center justify-between gap-2 border-b border-band-border bg-accent px-3 py-2 text-sm text-accent-foreground"
  >
    <span>A new version of Sa'Bai is ready. Reload when you're between patients to update.</span>
    <div class="flex items-center gap-2">
      <Button size="xs" variant="outline" @click="dismissed = true">
        Later
      </Button>
      <Button size="xs" @click="applyUpdate">
        Reload to update
      </Button>
    </div>
  </div>
</template>
