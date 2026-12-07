<script setup lang="ts">
const props = defineProps<{ totals: DayStats }>()
</script>

<template>
  <ul aria-label="Totals for the selected days" class="mb-3 grid grid-cols-2 gap-2 md:grid-cols-3 xl:grid-cols-5">
    <li v-for="key in SUMMARY_KEYS" :key="key" class="border border-band-border bg-card px-3 py-2">
      <p class="text-2xl font-bold tabular-nums">
        {{ props.totals[key].toLocaleString('en-GB') }}
      </p>
      <p class="text-xs font-semibold">
        {{ metricInfo(key).label }}
      </p>
      <p class="text-xs text-muted-foreground">
        {{ metricInfo(key).hint }}
      </p>
    </li>
  </ul>
</template>
