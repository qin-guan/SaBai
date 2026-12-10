<script lang="ts">
import type { FlagDirection, FlagSeverity } from '~/utils/clinicalFlags'

/*
 * One look for an abnormal clinical value wherever it appears (README "Status
 * and flags"): bold, in the severity's colour, on its tint, with a result flag
 * (FlagMark: H / L, HH / LL when critical, filled red for critical, outlined
 * amber for a warning), so severity and direction read without colour. The
 * input a reading is typed into, the cell that shows it in a summary and the
 * note under it all use these, so a flagged value looks the same on entry and
 * when read back.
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
/**
 * Says why a reading is flagged, under its field (e.g. "Fever (above 37.5 °C)"),
 * after its result flag (H / L…; `direction` left out for findings that are
 * not high or low, such as low vision). `detail` is a quieter second part,
 * such as the threshold that was crossed. Announced politely, so typing a
 * flagged reading is heard as well as seen.
 */
const props = defineProps<{
  severity: FlagSeverity
  direction?: FlagDirection
  detail?: string | null
}>()

const spoken = computed(() => {
  const words = flagMarkSpoken({ severity: props.severity, direction: props.direction })
  return `${words.charAt(0).toUpperCase()}${words.slice(1)}:`
})
</script>

<template>
  <p
    role="status"
    class="flex items-start gap-1.5 text-xs font-bold touch:text-sm"
    :class="props.severity === 'critical' ? 'text-destructive' : 'text-warning'"
    :data-severity="props.severity"
  >
    <FlagMark :severity="props.severity" :direction="props.direction" :spoken="false" />
    <span class="min-w-0 self-center">
      <span class="sr-only">{{ spoken }} </span>
      <slot />
      <span v-if="props.detail" class="block font-normal text-muted-foreground">{{ props.detail }}</span>
    </span>
  </p>
</template>
