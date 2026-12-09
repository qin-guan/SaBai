<script setup lang="ts">
import { useElementSize } from '@vueuse/core'
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select'

/** Narrowest slot (px) a number above a bar still fits in, and a day label under it. */
const VALUE_FITS_AT = 26
const DAY_FITS_AT = 20

const props = defineProps<{
  days: readonly DayStats[]
  /** The compared days, lined up first day against first day. */
  compared?: readonly DayStats[] | null
  /** What the compared days are, e.g. "2 Dec – 8 Dec 2025". */
  comparedLabel?: string
}>()

const metric = ref<MetricKey>('patientsSeen')
const info = computed(() => metricInfo(metric.value))
const pairs = computed(() => props.days.map((day, i) => ({ day, before: props.compared?.[i] ?? null })))
const max = computed(() => Math.max(0, ...pairs.value.flatMap(p => [p.day[metric.value], p.before?.[metric.value] ?? 0])))

// Labels are thinned out by the room there really is, so they never run into each other on a phone.
const plot = ref<HTMLElement>()
const { width } = useElementSize(plot)
const slot = computed(() => (props.days.length > 0 && width.value > 0 ? width.value / props.days.length : 40))
const showValues = computed(() => slot.value >= VALUE_FITS_AT)
const labelEvery = computed(() => Math.max(1, Math.ceil(DAY_FITS_AT / slot.value)))
const showDay = (i: number) => i % labelEvery.value === 0

function title(p: { day: DayStats, before: DayStats | null }) {
  const now = `${longDayLabel(p.day.date)}: ${p.day[metric.value]}`
  return p.before ? `${now} (${longDayLabel(p.before.date)}: ${p.before[metric.value]})` : now
}
</script>

<template>
  <AppPanel :title="`${info.label} per day`" :description="info.hint" class="mb-3">
    <FormField v-slot="{ id }" label="Chart measure" hide-label class="mb-3 md:hidden">
      <NativeSelect :id="id" v-model="metric">
        <NativeSelectOption v-for="m in METRICS" :key="m.key" :value="m.key">
          {{ m.label }}
        </NativeSelectOption>
      </NativeSelect>
    </FormField>
    <div role="group" aria-label="Chart measure" class="mb-3 flex flex-wrap gap-1.5 max-md:hidden">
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
    <p v-if="props.compared" aria-hidden="true" class="mb-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground" data-chart-legend>
      <span class="inline-flex items-center gap-1.5"><span class="size-2.5 shrink-0 bg-chrome" />Selected days</span>
      <span class="inline-flex items-center gap-1.5"><span class="size-2.5 shrink-0 bg-chrome/30" />{{ props.comparedLabel ?? 'Compared days' }}</span>
    </p>
    <!-- The table below has the same numbers, so the bars are hidden from screen readers. -->
    <div ref="plot" aria-hidden="true" class="flex h-56 items-end border-b border-band-border" data-chart-plot>
      <div
        v-for="p in pairs"
        :key="p.day.date"
        :title="title(p)"
        class="flex h-full min-w-0 flex-1 flex-col justify-end px-px sm:px-1.5 lg:px-3"
      >
        <span class="mb-1 h-4 overflow-hidden text-center text-xs tabular-nums text-muted-foreground">
          {{ showValues ? p.day[metric] : '' }}
        </span>
        <div class="flex h-[80%] items-end gap-px">
          <div v-if="p.before" class="min-w-0 flex-1 bg-chrome/30" :style="{ height: `${barPercent(p.before[metric], max)}%` }" />
          <div class="min-w-0 flex-1 bg-chrome" :style="{ height: `${barPercent(p.day[metric], max)}%` }" />
        </div>
      </div>
    </div>
    <div aria-hidden="true" class="mt-1 flex">
      <span
        v-for="(p, i) in pairs"
        :key="p.day.date"
        class="min-w-0 flex-1 overflow-hidden text-center text-xs leading-tight text-muted-foreground"
      >
        <template v-if="showDay(i)">
          <span class="block">{{ axisDayLabel(p.day.date)[0] }}</span>
          <span class="block tabular-nums">{{ axisDayLabel(p.day.date)[1] }}</span>
        </template>
      </span>
    </div>
  </AppPanel>
</template>
