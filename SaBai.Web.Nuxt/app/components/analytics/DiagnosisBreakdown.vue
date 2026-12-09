<script setup lang="ts">
import type { SaBaiAPIEndpointsAnalyticsDailyGetDiagnosisCategoryStats as CategoryStats } from '@sabai/sdk/types'

const props = defineProps<{
  categories: readonly CategoryStats[]
  /** The compared days' categories, when a comparison is on and loaded. */
  compared?: readonly CategoryStats[] | null
}>()

const before = computed(() => new Map((props.compared ?? []).map(c => [c.category ?? '', c.total])))
/** Every category of either period, the selected days' biggest first. */
const rows = computed(() => {
  const now = props.categories.map(c => ({ category: c.category, total: c.total, was: before.value.get(c.category ?? '') ?? 0 }))
  const seen = new Set(props.categories.map(c => c.category ?? ''))
  const gone = (props.compared ?? []).filter(c => !seen.has(c.category ?? '')).map(c => ({ category: c.category, total: 0, was: c.total }))
  return [...now, ...gone]
})
const recorded = computed(() => props.categories.reduce((n, c) => n + c.total, 0))
const summary = computed(() => {
  if (!recorded.value)
    return 'None recorded on these days.'
  const top = [...props.categories].sort((a, b) => b.total - a.total)[0]
  return `${recorded.value.toLocaleString('en-GB')} recorded${top ? ` · most: ${diagnosisCategoryLabel(top.category)}` : ''}`
})
const max = computed(() => Math.max(0, ...rows.value.flatMap(r => [r.total, r.was])))
</script>

<template>
  <AppPanel title="Diagnoses by category" :description="summary" class="mb-3" flush collapsible collapse-key="analytics-diagnoses">
    <StateMessage v-if="rows.length === 0" message="No diagnoses recorded on these days." />
    <ul v-else class="divide-y divide-border">
      <li v-for="r in rows" :key="r.category ?? 'uncategorised'" class="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 px-3 py-2 sm:grid-cols-[11rem_minmax(0,1fr)_auto]">
        <span class="min-w-0 text-xs font-semibold break-words touch:text-sm">{{ diagnosisCategoryLabel(r.category) }}</span>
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
          <span v-if="props.compared" class="text-muted-foreground"> · was {{ r.was.toLocaleString('en-GB') }}</span>
        </span>
      </li>
    </ul>
  </AppPanel>
</template>
