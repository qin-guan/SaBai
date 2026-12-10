<script setup lang="ts">
import { PhCheckCircle, PhInfo, PhWarning, PhWarningOctagon } from '@phosphor-icons/vue'
import type { StatusTone } from '~/utils/statusTone'

/**
 * The one status chip of the app: square, `text-xs` semibold, tinted by
 * meaning. Colour is for states that need a look; the ordinary state of a
 * row (Active, Open…) is `neutral` or not shown at all, so the exceptions
 * stand out in a column.
 * Tones are described in utils/statusTone.ts.
 */
const props = withDefaults(defineProps<{
  tone?: StatusTone
  /** Show the tone's icon too (for safety-relevant states, so colour is not the only cue). */
  icon?: boolean
}>(), { tone: 'neutral', icon: false })

const icon = computed(() => ({
  success: PhCheckCircle,
  warning: PhWarning,
  danger: PhWarningOctagon,
  info: PhInfo,
  neutral: null,
})[props.tone])
</script>

<template>
  <span
    data-slot="status-badge"
    class="inline-flex h-6 w-fit shrink-0 items-center gap-1 justify-self-start border px-1.5 text-xs font-semibold whitespace-nowrap"
    :class="STATUS_TONE_CLASSES[props.tone]"
    :data-tone="props.tone"
  >
    <component :is="icon" v-if="props.icon && icon" class="size-3.5 shrink-0" weight="bold" aria-hidden="true" />
    <slot />
  </span>
</template>
