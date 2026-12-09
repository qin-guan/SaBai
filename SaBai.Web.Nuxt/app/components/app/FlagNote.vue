<script lang="ts">
import type { FlagSeverity } from '~/utils/clinicalFlags'

/*
 * One look for an abnormal clinical value wherever it appears (README "Status
 * and flags"): bold, in the severity's colour, on its tint, with a warning
 * icon. Critical is red with a filled icon, a warning amber with an outlined
 * one, so the two still differ without colour. The input a reading is typed
 * into, the cell that shows it in a summary and the note under it all use
 * these, so a flagged value looks the same on entry and when read back.
 */

/** Classes for a text or number input holding a flagged reading (merged over the input's own). */
export const FLAGGED_INPUT_CLASSES: Record<FlagSeverity, string> = {
  critical: 'border-destructive bg-destructive-subtle text-destructive font-bold',
  warning: 'border-warning-border bg-warning-subtle text-warning font-bold',
}

/** Tint for a read-only cell (summary grid, table cell) holding a flagged reading. */
export const FLAGGED_CELL_CLASSES: Record<FlagSeverity, string> = {
  critical: 'bg-destructive-subtle',
  warning: 'bg-warning-subtle',
}

/** The flagged value itself inside such a cell. */
export const FLAGGED_TEXT_CLASSES: Record<FlagSeverity, string> = {
  critical: 'font-bold text-destructive',
  warning: 'font-bold text-warning',
}
</script>

<script setup lang="ts">
import { PhWarning } from '@phosphor-icons/vue'

/**
 * Says why a reading is flagged, under its field (e.g. "Fever (above 37.5 °C)").
 * `detail` is a quieter second part, such as the threshold that was crossed.
 * Announced politely, so typing a flagged reading is heard as well as seen.
 */
const props = defineProps<{
  severity: FlagSeverity
  detail?: string | null
}>()
</script>

<template>
  <p
    role="status"
    class="flex items-start gap-1 text-xs font-bold touch:text-sm"
    :class="props.severity === 'critical' ? 'text-destructive' : 'text-warning'"
    :data-severity="props.severity"
  >
    <PhWarning
      class="mt-px size-3.5 shrink-0 touch:size-4"
      :weight="props.severity === 'critical' ? 'fill' : 'bold'"
      aria-hidden="true"
    />
    <span class="min-w-0">
      <span class="sr-only">{{ props.severity === 'critical' ? 'Critical:' : 'Abnormal:' }} </span>
      <slot />
      <span v-if="props.detail" class="block font-normal text-muted-foreground">{{ props.detail }}</span>
    </span>
  </p>
</template>
