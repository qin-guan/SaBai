<script setup lang="ts">
import toast from '~/classic/lib/toast'
import type { BroadcastNotification } from '~/classic/lib/validation/broadcasts'

/** The content of a broadcast's toast; shown with `showBroadcastToast` (broadcastToast.ts). */
defineProps<{
  /** The toast this is rendered in (what react-hot-toast passes to a message function). */
  t: { id: string }
  broadcast: BroadcastNotification
}>()
</script>

<template>
  <!-- react-hot-toast centres message text; broadcasts read better left-aligned. -->
  <div class="flex w-full items-start gap-3 text-left">
    <div class="min-w-0 flex-1">
      <p class="text-xs font-semibold uppercase text-text-muted">
        {{ broadcast.severity }}
      </p>
      <p class="font-semibold">{{ broadcast.title }}</p>
      <p class="line-clamp-3 text-sm whitespace-pre-line">{{ broadcast.body }}</p>
      <p v-if="broadcast.createdBy" class="mt-1 text-xs text-text-muted">
        From {{ broadcast.createdBy }}
      </p>
    </div>
    <button
      type="button"
      aria-label="Dismiss notification"
      class="-m-1 flex size-8 shrink-0 items-center justify-center text-xl leading-none text-text-muted hover:cursor-pointer hover:text-text touch:size-11 touch:text-2xl"
      @click="toast.dismiss(t.id)"
    >
      ×
    </button>
  </div>
</template>
