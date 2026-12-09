<script setup lang="ts">
const props = defineProps<{
  totals: DayStats
  /** Totals of the compared days, when a comparison is on and loaded. */
  compared?: DayStats | null
}>()
</script>

<template>
  <!-- The page's key figures, in the app's one key-figure look (StatTile). -->
  <ul aria-label="Totals for the selected days" class="grid grid-cols-2 gap-2 md:grid-cols-3 xl:grid-cols-5">
    <li v-for="key in SUMMARY_KEYS" :key="key" class="flex min-w-0 flex-col gap-0.5 border border-border bg-card px-3 py-2" :title="metricInfo(key).hint">
      <StatTile
        :label="metricInfo(key).label"
        :value="props.totals[key].toLocaleString('en-GB')"
        :detail="props.compared ? undefined : metricInfo(key).hint"
      />
      <ChangeNote v-if="props.compared" :current="props.totals[key]" :previous="props.compared[key]" />
    </li>
  </ul>
</template>
