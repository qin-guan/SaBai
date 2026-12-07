<script setup lang="ts">
import { PhWarning } from '@phosphor-icons/vue'
import type { SaBaiAPIEndpointsPatientsGetResponse } from '@sabai/sdk/types'
import { clinicalFlags } from '~/utils/clinicalFlags'

/**
 * Red warning band for the consult page: conditions found in this visit's
 * vitals and child vitals that the doctor should see before anything else.
 * Shows nothing when there are none (or nothing is recorded yet).
 */
const props = defineProps<{ visitId: string, visitDate: string, patient: Pick<SaBaiAPIEndpointsPatientsGetResponse, 'dateOfBirth' | 'gender'> }>()

const { data: vitals } = useVisitVitals(() => props.visitId)
const { data: child } = useVitalsChildVitals(() => vitals.value?.id)

const age = computed(() => {
  const ms = new Date(props.visitDate).getTime() - new Date(props.patient.dateOfBirth).getTime()
  return Math.floor(ms / (365.25 * 24 * 60 * 60 * 1000))
})
const flags = computed(() => clinicalFlags(vitals.value, child.value, { age: age.value, gender: props.patient.gender }))
const summary = computed(() => flags.value.map(f => (f.detail ? `${f.label} (${f.detail})` : f.label)).join(', '))
</script>

<template>
  <div
    v-if="flags.length"
    role="alert"
    class="flex items-start gap-2 bg-destructive px-3 py-2 text-white"
    data-testid="clinical-flags"
  >
    <PhWarning class="mt-0.5 size-5 shrink-0" weight="fill" aria-hidden="true" />
    <div class="min-w-0">
      <p class="text-sm font-bold">
        Check before consulting
      </p>
      <p class="sr-only">
        {{ summary }}
      </p>
      <ul class="mt-1 flex flex-wrap gap-1.5" aria-hidden="true">
        <li v-for="flag in flags" :key="flag.label" class="border border-white/60 bg-white/15 px-1.5 py-0.5 text-xs leading-5 font-semibold">
          {{ flag.label }}<span v-if="flag.detail" class="font-normal text-white/85"> · {{ flag.detail }}</span>
        </li>
      </ul>
    </div>
  </div>
</template>
