<script setup lang="ts">
import { useElementSize } from '@vueuse/core'
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select'

/** Width (px) of one digit above a bar plus the breathing room around the number, and the narrowest slot a day label fits in. */
const DIGIT_WIDTH = 8
const VALUE_PADDING = 6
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
// The numbers are shown above the bars only when the longest of them fits its slot; otherwise they would run into each other.
const fmt = (n: number) => n.toLocaleString('en-GB')
const longest = computed(() => Math.max(1, ...props.days.map(d => fmt(d[metric.value]).length)))
const showValues = computed(() => slot.value >= longest.value * DIGIT_WIDTH + VALUE_PADDING)

// One day's exact figures are always readable under the chart: the latest day, or the bar last tapped or hovered.
const picked = ref<number | null>(null)
const shown = computed(() => pairs.value[Math.min(picked.value ?? pairs.value.length - 1, pairs.value.length - 1)] ?? null)
watch(() => props.days.map(d => d.date).join(), () => (picked.value = null))
const labelEvery = computed(() => Math.max(1, Math.ceil(DAY_FITS_AT / slot.value)))
const showDay = (i: number) => i % labelEvery.value === 0

function title(p: { day: DayStats, before: DayStats | null }) {
  const now = `${longDayLabel(p.day.date)}: ${fmt(p.day[metric.value])}`
  return p.before ? `${now} (${longDayLabel(p.before.date)}: ${fmt(p.before[metric.value])})` : now
}
</script>

<template>
  <AppPanel :title="`${info.label} per day`" :description="info.hint">
    <FormField v-slot="{ id }" label="Chart measure" hide-label class="mb-3 md:hidden">
      <NativeSelect :id="id" v-model="metric">
        <NativeSelectOption v-for="m in METRICS" :key="m.key" :value="m.key">
          {{ m.label }}
        </NativeSelectOption>
      </NativeSelect>
    </FormField>
    <!-- The app's one segmented look (see Segmented.vue), wrapping onto a second line when the panel is narrow. -->
    <div role="group" aria-label="Chart measure" class="mb-3 flex w-fit flex-wrap border border-band-border bg-card max-md:hidden">
      <button
        v-for="m in METRICS"
        :key="m.key"
        type="button"
        class="flex h-7 items-center px-2.5 text-xs font-semibold whitespace-nowrap touch:h-11 touch:px-3 touch:text-sm"
        :class="metric === m.key ? 'bg-chrome text-white' : 'text-chrome hover:bg-accent'"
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
        v-for="(p, i) in pairs"
        :key="p.day.date"
        :title="title(p)"
        class="flex h-full min-w-0 flex-1 cursor-pointer flex-col justify-end px-px sm:px-1.5 lg:px-3"
        :class="shown === p && 'bg-accent'"
        @click="picked = i"
        @mouseenter="picked = i"
      >
        <span class="mb-1 block h-4 text-center text-xs leading-4 whitespace-nowrap tabular-nums text-muted-foreground">
          {{ showValues ? fmt(p.day[metric]) : '' }}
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
    <!-- Hidden from screen readers with the rest of the chart: the table below has every figure. -->
    <p v-if="shown" aria-hidden="true" class="mt-2 flex flex-wrap gap-x-2 border-t border-border pt-2 text-xs touch:text-sm" data-chart-readout>
      <span class="font-semibold">{{ longDayLabel(shown.day.date) }}: <span class="tabular-nums">{{ fmt(shown.day[metric]) }}</span></span>
      <span v-if="shown.before" class="text-muted-foreground">{{ longDayLabel(shown.before.date) }}: <span class="tabular-nums">{{ fmt(shown.before[metric]) }}</span></span>
    </p>
  </AppPanel>
</template>
