<script setup lang="ts">
import type { SaBaiAPIEndpointsAnalyticsDailyGetGenderStats as GenderStats } from '@sabai/sdk/types'

const props = defineProps<{
  genders: GenderStats
  /** The compared days' split, when a comparison is on and loaded. */
  compared?: GenderStats | null
}>()

const rows = computed(() => [
  { key: 'male', label: 'Male', total: props.genders.male, was: props.compared?.male ?? 0 },
  { key: 'female', label: 'Female', total: props.genders.female, was: props.compared?.female ?? 0 },
])
const sum = computed(() => props.genders.male + props.genders.female)
const max = computed(() => Math.max(0, ...rows.value.flatMap(r => [r.total, r.was])))
const percent = (n: number) => (sum.value > 0 ? `${Math.round((n / sum.value) * 100)}%` : '–')
</script>

<template>
  <AppPanel title="Patients seen by gender" flush>
    <StateMessage v-if="sum === 0" message="No patients seen on these days." />
    <ul v-else class="divide-y divide-border">
      <li v-for="r in rows" :key="r.key" class="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 px-3 py-2 sm:grid-cols-[11rem_minmax(0,1fr)_auto]">
        <span class="min-w-0 text-xs font-semibold touch:text-sm">{{ r.label }}</span>
        <div aria-hidden="true" class="grid gap-px max-sm:order-last max-sm:col-span-2">
          <div class="h-2.5 bg-muted">
            <div class="h-2.5 bg-chrome" :style="{ width: `${barPercent(r.total, max)}%` }" />
          </div>
          <div v-if="props.compared" class="h-1.5 bg-muted">
            <div class="h-1.5 bg-chrome/30" :style="{ width: `${barPercent(r.was, max)}%` }" />
          </div>
        </div>
        <span class="text-right text-xs whitespace-nowrap tabular-nums touch:text-sm">
          <span class="font-bold">{{ r.total.toLocaleString('en-GB') }}</span>
          <span class="text-muted-foreground"> · {{ percent(r.total) }}</span>
          <span v-if="props.compared" class="text-muted-foreground"> · was {{ r.was.toLocaleString('en-GB') }}</span>
        </span>
      </li>
    </ul>
  </AppPanel>
</template>
