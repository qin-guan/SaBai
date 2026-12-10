<script setup lang="ts">
/**
 * The one low-stock flag of the app: "Low stock" (warning) when what can be
 * ordered is at or under the ingredient's low-stock level, "Out of stock"
 * (danger) when nothing can be. Used by the stock lists, the orders queue and
 * the medication analytics, so the same level reads the same everywhere.
 * Renders nothing when stock is fine.
 */
const props = withDefaults(defineProps<{
  /** Nothing left to order. */
  out?: boolean
  /** At or under the low-stock level (implied by `out`). */
  low?: boolean
  /** "Low" / "Out" where a column already says it is about stock. */
  short?: boolean
}>(), { out: false, low: false, short: false })
</script>

<template>
  <StatusBadge v-if="props.out" tone="danger" icon data-stock-level="out">
    {{ props.short ? 'Out' : 'Out of stock' }}
  </StatusBadge>
  <StatusBadge v-else-if="props.low" tone="warning" icon data-stock-level="low">
    {{ props.short ? 'Low' : 'Low stock' }}
  </StatusBadge>
</template>
