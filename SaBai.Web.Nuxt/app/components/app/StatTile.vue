<script setup lang="ts">
/**
 * A key figure: small label above, large number below, optional detail line.
 * Used for analytics summaries, bill balances and the count cells of worklist
 * views, so a key number looks the same wherever it appears.
 */
const props = defineProps<{
  label: string
  value: string | number
  detail?: string
  /** Colour the value by meaning (e.g. money owed in warning; muted for a zero that needs no look). */
  tone?: 'default' | 'muted' | 'warning' | 'danger' | 'success'
}>()
</script>

<template>
  <div class="flex min-w-0 flex-col gap-0.5">
    <span class="text-xs font-semibold text-muted-foreground touch:text-sm">{{ props.label }}</span>
    <span
      class="text-xl leading-tight font-bold tabular-nums"
      :class="{
        'text-muted-foreground': props.tone === 'muted',
        'text-warning': props.tone === 'warning',
        'text-destructive': props.tone === 'danger',
        'text-success': props.tone === 'success',
      }"
    >
      <slot name="value">{{ props.value }}</slot>
    </span>
    <span v-if="props.detail || $slots.detail" class="text-xs text-muted-foreground touch:text-sm">
      <slot name="detail">{{ props.detail }}</slot>
    </span>
  </div>
</template>
