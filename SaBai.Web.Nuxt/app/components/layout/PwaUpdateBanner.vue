<script setup lang="ts">
import { Button } from '@/components/ui/button'

/**
 * A new build normally installs by itself once the person is idle with nothing
 * unsaved (`usePwaUpdate`). This banner is the fallback for when that is not
 * possible: it offers the update by hand. Mounted inside the sticky app-bar
 * stack (and a sticky wrapper on the blank layout) so it stays visible while
 * scrolling; dismissing it only hides the banner, the update still installs
 * at the next quiet moment.
 */
const { updateReady, needsPrompt, applyUpdate } = usePwaUpdate()
const dismissed = ref(false)
const showBanner = computed(() => updateReady.value && needsPrompt.value && !dismissed.value)
</script>

<template>
  <div
    v-if="showBanner"
    role="status"
    class="flex flex-wrap items-center justify-between gap-2 border-b border-band-border bg-accent px-3 py-2 text-sm text-accent-foreground"
  >
    <span>A new version of Sa'Bai is ready. It installs by itself once your work is saved, or update now.</span>
    <div class="flex items-center gap-2">
      <Button size="xs" variant="outline" @click="dismissed = true">
        Later
      </Button>
      <Button size="xs" @click="applyUpdate">
        Update
      </Button>
    </div>
  </div>
</template>
