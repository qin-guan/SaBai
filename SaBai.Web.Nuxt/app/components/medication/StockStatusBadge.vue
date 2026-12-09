<script setup lang="ts">
/**
 * A batch's status. Active is the ordinary state, so it is plain muted text
 * rather than a chip; a batch out of use (discarded, donated) gets the neutral
 * badge, so in a column of batches the few that are out of use stand out.
 */
const props = defineProps<{ status: StockStatus }>()
</script>

<template>
  <span v-if="props.status === 'active'" class="text-xs text-muted-foreground touch:text-sm">
    {{ stockStatusLabel(props.status) }}
  </span>
  <StatusBadge v-else tone="neutral">
    {{ stockStatusLabel(props.status) }}
  </StatusBadge>
</template>
