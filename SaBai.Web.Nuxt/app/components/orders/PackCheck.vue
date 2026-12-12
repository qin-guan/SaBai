<script setup lang="ts">
import { PhCheck } from '@phosphor-icons/vue'

/**
 * The pack box at the left of a medication row. One control, one place, for both
 * states: empty = not packed yet, green tick = packed. Clicking toggles it. When
 * the viewer cannot pack (`interactive` false) it is a static indicator so the
 * state is still visible and the column stays aligned.
 */
defineProps<{
  packed: boolean
  interactive: boolean
  disabled?: boolean
  /** Accessible name of the medication, e.g. "Amoxicillin for Somchai". */
  label: string
}>()
defineEmits<{ toggle: [] }>()
</script>

<template>
  <button
    v-if="interactive"
    type="button"
    class="group/pack flex size-9 shrink-0 items-center justify-center outline-none disabled:pointer-events-none disabled:opacity-50 touch:size-11"
    :aria-pressed="packed"
    :aria-label="`${packed ? 'Unpack' : 'Pack'} ${label}`"
    :title="packed ? 'Packed. Click to move it back to waiting.' : 'Click when it is in the bag.'"
    :disabled="disabled"
    :data-pack="packed ? undefined : ''"
    :data-unpack="packed ? '' : undefined"
    @click="$emit('toggle')"
  >
    <span
      class="flex size-7 items-center justify-center border-2 transition-colors group-focus-visible/pack:outline-2 group-focus-visible/pack:outline-offset-2 group-focus-visible/pack:outline-ring touch:size-8"
      :class="packed
        ? 'border-success bg-success text-white group-hover/pack:bg-success/85'
        : 'border-input bg-card text-transparent group-hover/pack:border-primary group-hover/pack:text-primary/40 group-focus-visible/pack:border-primary group-focus-visible/pack:text-primary/40'"
    >
      <PhCheck weight="bold" class="size-4 touch:size-5" aria-hidden="true" />
    </span>
  </button>
  <span v-else class="flex size-9 shrink-0 items-center justify-center touch:size-11" :data-packed-state="packed ? 'packed' : 'waiting'">
    <span
      class="flex size-7 items-center justify-center border-2 touch:size-8"
      :class="packed ? 'border-success bg-success text-white' : 'border-border bg-muted/50'"
    >
      <PhCheck v-if="packed" weight="bold" class="size-4 touch:size-5" aria-hidden="true" />
    </span>
    <span class="sr-only">{{ packed ? 'Packed' : 'Not packed' }}</span>
  </span>
</template>
