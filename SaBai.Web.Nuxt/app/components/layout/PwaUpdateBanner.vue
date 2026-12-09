<script setup lang="ts">
import { PhArrowClockwise, PhWarningCircle } from '@phosphor-icons/vue'
import { Button } from '@/components/ui/button'

const { $pwa } = useNuxtApp()
const dismissed = ref(false)
const route = useRoute()
// Dev only: add ?preview-update to any URL to see the banner without a new deploy.
const preview = computed(() => import.meta.dev && 'preview-update' in route.query)
const showBanner = computed(() => (Boolean($pwa?.needRefresh) || preview.value) && !dismissed.value)

async function applyUpdate() {
  if (preview.value && !$pwa?.needRefresh) {
    dismissed.value = true
    return
  }
  await $pwa?.updateServiceWorker?.(true)
}
</script>

<template>
  <!-- Solid red so it can't be missed: staff should reload soon to get fixes. -->
  <div
    v-if="showBanner"
    role="status"
    class="flex flex-wrap items-center justify-between gap-2 bg-destructive px-3 py-2 text-sm text-white"
  >
    <span class="flex min-w-0 items-center gap-2">
      <PhWarningCircle weight="fill" class="size-5 shrink-0" aria-hidden="true" />
      <span><strong>Update ready.</strong> Reload Sa'Bai when you're between patients to get the new version.</span>
    </span>
    <div class="flex items-center gap-2">
      <Button
        size="sm"
        variant="ghost"
        class="text-white hover:bg-white/15 hover:text-white"
        @click="dismissed = true"
      >
        Later
      </Button>
      <Button
        size="sm"
        class="bg-white font-bold text-destructive hover:bg-white/90"
        @click="applyUpdate"
      >
        <PhArrowClockwise weight="bold" aria-hidden="true" /> Reload now
      </Button>
    </div>
  </div>
</template>
