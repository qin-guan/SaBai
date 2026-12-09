<script setup lang="ts">
/** Past this many days the per-bar labels no longer fit, so only every few are shown. */
const DENSE_AFTER_DAYS = 16

const props = defineProps<{ days: readonly DayStats[] }>()

const metric = ref<MetricKey>('patientsSeen')
const info = computed(() => metricInfo(metric.value))
const max = computed(() => Math.max(0, ...props.days.map(d => d[metric.value])))
const dense = computed(() => props.days.length > DENSE_AFTER_DAYS)
const labelEvery = computed(() => Math.ceil(props.days.length / 14))
const showLabel = (i: number) => !dense.value || i % labelEvery.value === 0
</script>

<template>
  <AppPanel :title="`${info.label} per day`" :description="info.hint" class="mb-3">
    <div role="group" aria-label="Chart measure" class="mb-3 flex flex-wrap gap-1.5">
      <button
        v-for="m in METRICS"
        :key="m.key"
        type="button"
        class="h-7 border px-2.5 text-xs font-semibold touch:h-11 touch:px-3 touch:text-sm"
        :class="metric === m.key ? 'border-chrome bg-chrome text-white' : 'border-band-border bg-card text-chrome hover:bg-accent'"
        :aria-pressed="metric === m.key"
        @click="metric = m.key"
      >
        {{ m.label }}
      </button>
    </div>
    <!-- The table below has the same numbers, so the bars are hidden from screen readers. -->
    <div aria-hidden="true" class="flex h-56 items-end gap-1 border-b border-band-border">
      <div
        v-for="(day, i) in props.days"
        :key="day.date"
        :title="`${longDayLabel(day.date)}: ${day[metric]}`"
        class="flex h-full min-w-0 flex-1 flex-col justify-end"
      >
        <span class="mb-1 h-4 text-center text-xs tabular-nums text-muted-foreground">
          {{ showLabel(i) ? day[metric] : '' }}
        </span>
        <div class="w-full bg-chrome" :style="{ height: `${barPercent(day[metric], max) * 0.8}%` }" />
      </div>
    </div>
    <div aria-hidden="true" class="mt-1 flex gap-1">
      <span
        v-for="(day, i) in props.days"
        :key="day.date"
        class="min-w-0 flex-1 truncate text-center text-[0.8125rem] text-muted-foreground"
      >
        {{ showLabel(i) ? shortDayLabel(day.date) : '' }}
      </span>
    </div>
  </AppPanel>
</template>
