<script setup lang="ts">
const props = defineProps<{
  totals: DayStats
  /** Totals of the compared days, when a comparison is on and loaded. */
  compared?: DayStats | null
}>()
</script>

<template>
  <ul aria-label="Totals for the selected days" class="mb-3 grid grid-cols-2 gap-2 md:grid-cols-3 xl:grid-cols-5">
    <li v-for="key in SUMMARY_KEYS" :key="key" class="min-w-0 border border-band-border bg-card px-3 py-2" :title="metricInfo(key).hint">
      <p class="text-2xl font-bold tabular-nums">
        {{ props.totals[key].toLocaleString('en-GB') }}
      </p>
      <p class="text-xs font-semibold break-words touch:text-sm">
        {{ metricInfo(key).label }}
      </p>
      <ChangeNote v-if="props.compared" :current="props.totals[key]" :previous="props.compared[key]" />
      <p v-else class="text-xs break-words text-muted-foreground">
        {{ metricInfo(key).hint }}
      </p>
    </li>
  </ul>
</template>
