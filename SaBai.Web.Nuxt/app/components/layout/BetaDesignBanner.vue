<script setup lang="ts">
import { Button } from '@/components/ui/button'

/**
 * Tells a device, on its first visit to the new design, that the design is
 * in beta and that the old one is a click away. Shown once: either button
 * remembers that it was seen on this device. If storage is blocked it shows
 * on every visit until dismissed, which is the lesser harm than never.
 */
const STORAGE_KEY = 'sabai.betaDesignNoticeSeen'

function readSeen() {
  try {
    return localStorage.getItem(STORAGE_KEY) === '1'
  }
  catch {
    return false
  }
}

function markSeen() {
  try {
    localStorage.setItem(STORAGE_KEY, '1')
  }
  catch {}
}

const show = ref(!readSeen())
const { switchToClassic } = useDesignPreference()

function dismiss() {
  markSeen()
  show.value = false
}

async function switchBack() {
  markSeen()
  show.value = false
  await switchToClassic()
}
</script>

<template>
  <div
    v-if="show"
    role="status"
    class="flex flex-wrap items-center justify-between gap-2 border-b border-band-border bg-accent px-3 py-2 text-sm text-accent-foreground"
  >
    <span>New Sa'Bai design (beta). Switch to the old design from the sidebar anytime.</span>
    <div class="flex items-center gap-2">
      <Button size="xs" variant="outline" @click="switchBack">
        Use old design
      </Button>
      <Button size="xs" @click="dismiss">
        Dismiss
      </Button>
    </div>
  </div>
</template>
