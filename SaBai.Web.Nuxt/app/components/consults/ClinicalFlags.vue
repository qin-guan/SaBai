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
const { data: puberty } = useVitalsPuberty(() => vitals.value?.id)

const age = computed(() => {
  const ms = new Date(props.visitDate).getTime() - new Date(props.patient.dateOfBirth).getTime()
  return Math.floor(ms / (365.25 * 24 * 60 * 60 * 1000))
})
const ageMonths = computed(() => ageInMonths(props.patient.dateOfBirth, props.visitDate))
const flags = computed(() => clinicalFlags(vitals.value, child.value, { age: age.value, gender: props.patient.gender, ageMonths: ageMonths.value }))

/** Child screening answers recorded for the visit, shown for context: puberty "yes" is not abnormal. */
const screening = computed(() => {
  const answers: { label: string, value: string }[] = []
  for (const { sign, label } of pubertySignsFor(props.patient.gender)) {
    const answer = puberty.value?.[sign]
    if (answer != null)
      answers.push({ label, value: answer ? 'Yes' : 'No' })
  }
  return answers
})
const summary = computed(() => flags.value.map(f => (f.detail ? `${f.label} (${f.detail})` : f.label)).join(', '))
</script>

<template>
  <div v-if="flags.length || screening.length" class="flex flex-col gap-2">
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
    <dl
      v-if="screening.length"
      class="flex flex-wrap gap-x-4 gap-y-1 border border-border bg-stripe px-3 py-2 text-xs touch:text-sm"
      aria-label="Puberty screening"
      data-testid="puberty-screening"
    >
      <div v-for="answer in screening" :key="answer.label" class="flex gap-1">
        <dt class="font-semibold">
          {{ answer.label }}:
        </dt>
        <dd>{{ answer.value }}</dd>
      </div>
    </dl>
  </div>
</template>
