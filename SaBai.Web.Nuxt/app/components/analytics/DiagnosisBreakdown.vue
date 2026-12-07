<script setup lang="ts">
import type { SaBaiAPIEndpointsAnalyticsDailyGetDiagnosisCategoryStats as CategoryStats } from '@sabai/sdk/types'

const props = defineProps<{ categories: readonly CategoryStats[] }>()
const max = computed(() => Math.max(0, ...props.categories.map(c => c.total)))
</script>

<template>
  <AppPanel title="Diagnoses by category" class="mb-3" flush>
    <StateMessage v-if="props.categories.length === 0" message="No diagnoses recorded in these days." />
    <ul v-else class="divide-y divide-border">
      <li v-for="c in props.categories" :key="c.category ?? 'uncategorised'" class="flex items-center gap-3 px-3 py-2">
        <span class="w-44 shrink-0 text-xs font-semibold touch:text-sm">{{ diagnosisCategoryLabel(c.category) }}</span>
        <div aria-hidden="true" class="h-2.5 flex-1 bg-muted">
          <div class="h-2.5 bg-chrome" :style="{ width: `${barPercent(c.total, max)}%` }" />
        </div>
        <span class="w-10 text-right text-xs font-bold tabular-nums touch:text-sm">{{ c.total }}</span>
      </li>
    </ul>
  </AppPanel>
</template>
