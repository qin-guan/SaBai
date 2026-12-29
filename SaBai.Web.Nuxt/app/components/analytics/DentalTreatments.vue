<script setup lang="ts">
import type { SaBaiAPIEndpointsAnalyticsDentalTreatmentsGetTreatmentStats as TreatmentStats } from '@sabai/sdk/types'

const props = defineProps<{
  treatments: readonly TreatmentStats[]
  /** Distinct patients who received at least one treatment. */
  patientsTreated: number
  /** The compared days' figures, when a comparison is on and loaded. */
  compared?: readonly TreatmentStats[] | null
}>()

const rows = computed(() => props.treatments.map(t => ({
  key: t.treatment,
  label: TREATMENTS.find(x => x.key === t.treatment.toLowerCase())?.label ?? t.treatment,
  given: t.given,
  patients: t.patients,
  was: props.compared?.find(c => c.treatment === t.treatment)?.given ?? 0,
})))
const max = computed(() => Math.max(0, ...rows.value.flatMap(r => [r.given, r.was])))
const total = computed(() => rows.value.reduce((sum, r) => sum + r.given, 0))

const summary = computed(() => {
  if (total.value === 0)
    return 'No dental treatment was recorded on these days.'
  const n = props.patientsTreated
  return `${total.value.toLocaleString('en-GB')} ${total.value === 1 ? 'treatment' : 'treatments'} for ${n.toLocaleString('en-GB')} ${n === 1 ? 'patient' : 'patients'}. Each counts once per visit, however many teeth.`
})
</script>

<template>
  <AppPanel title="Dental treatments" :description="summary" flush data-dental-treatments>
    <ul class="divide-y divide-border">
      <li v-for="r in rows" :key="r.key" :data-treatment="r.key" class="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 px-3 py-2 sm:grid-cols-[11rem_minmax(0,1fr)_14rem]">
        <span class="min-w-0 text-xs font-semibold touch:text-sm">{{ r.label }}</span>
        <div aria-hidden="true" class="grid gap-px max-sm:order-last max-sm:col-span-2">
          <div class="h-2.5 bg-muted">
            <div class="h-2.5 bg-chrome" :style="{ width: `${barPercent(r.given, max)}%` }" />
          </div>
          <div v-if="props.compared" class="h-1.5 bg-muted">
            <div class="h-1.5 bg-chrome/30" :style="{ width: `${barPercent(r.was, max)}%` }" />
          </div>
        </div>
        <span class="text-right text-xs tabular-nums touch:text-sm">
          <span class="font-bold">{{ r.given.toLocaleString('en-GB') }}</span> given
          <span class="text-muted-foreground"> · {{ r.patients.toLocaleString('en-GB') }} {{ r.patients === 1 ? 'patient' : 'patients' }}<template v-if="props.compared"> · was {{ r.was.toLocaleString('en-GB') }}</template></span>
        </span>
      </li>
    </ul>
  </AppPanel>
</template>
