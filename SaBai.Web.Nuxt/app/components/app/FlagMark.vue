<script setup lang="ts">
import type { FlagDirection, FlagSeverity } from '~/utils/clinicalFlags'

/**
 * Result flag after an abnormal value, as in Epic's Results Review (README
 * "Status and flags"): "H" / "L" for high / low, doubled ("HH" / "LL") when
 * critical, and "!" / "!!" for a finding with no direction (diabetes history,
 * low vision). Critical is filled red, a warning outlined amber, so severity
 * and direction both read without colour. Screen readers hear the words
 * ("critically high") instead of the letters; `spoken` false leaves them to
 * the caller (FlagNote says them as its prefix).
 */
const props = withDefaults(defineProps<{
  severity: FlagSeverity
  direction?: FlagDirection
  spoken?: boolean
}>(), { spoken: true })

const code = computed(() => flagMarkCode({ severity: props.severity, direction: props.direction }))
const words = computed(() => flagMarkSpoken({ severity: props.severity, direction: props.direction }))
</script>

<template>
  <span
    data-slot="flag-mark"
    class="inline-flex h-5 min-w-5 shrink-0 items-center justify-center border px-0.5 align-middle text-xs leading-none font-bold not-italic tabular-nums touch:h-6 touch:min-w-6 touch:text-sm"
    :class="props.severity === 'critical'
      ? 'border-destructive bg-destructive text-white'
      : 'border-warning bg-card text-warning'"
    :data-severity="props.severity"
    :data-direction="props.direction"
    :title="words.charAt(0).toUpperCase() + words.slice(1)"
  >
    <span aria-hidden="true">{{ code }}</span>
    <span v-if="props.spoken" class="sr-only">({{ words }})</span>
  </span>
</template>
