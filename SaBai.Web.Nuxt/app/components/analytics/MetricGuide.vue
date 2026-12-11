<script setup lang="ts">
/** How every figure on the page is worked out, for anyone checking a number against the records (reference: it steps back from the figures). */
</script>

<template>
  <AppPanel
    title="How the numbers are counted"
    description="What each figure counts, and which day it falls on."
    collapsible
    collapse-key="analytics-metric-guide"
    tone="reference"
  >
    <ul class="mb-3 grid grid-cols-1 gap-1 text-xs touch:text-sm" data-guide-rules>
      <li>Each record is counted on the day it happened, in this device's time zone.</li>
      <li>With an age group chosen, a record counts when the patient was in that group on that day.</li>
      <li>Totals add up the days, except Patients seen, which counts each patient once.</li>
    </ul>
    <dl class="divide-y divide-border border-t border-border">
      <div v-for="m in METRICS" :key="m.key" class="grid grid-cols-1 gap-x-3 gap-y-0.5 py-2 sm:grid-cols-[9rem_minmax(0,1fr)]">
        <dt class="text-xs font-semibold touch:text-sm">
          {{ m.label }}
        </dt>
        <dd class="text-xs text-muted-foreground touch:text-sm">
          {{ m.detail }}
        </dd>
      </div>
    </dl>
  </AppPanel>
</template>
