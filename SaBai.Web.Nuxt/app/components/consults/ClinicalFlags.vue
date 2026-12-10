<script setup lang="ts">
import { PhWarning, PhWarningCircle } from '@phosphor-icons/vue'
import type { SaBaiAPIEndpointsPatientsGetResponse } from '@sabai/sdk/types'
import { clinicalFlags, flagContextFor } from '~/utils/clinicalFlags'

/**
 * Alert bands for the consult page: conditions found in this visit's vitals,
 * child vitals and vision that the doctor should see before anything else.
 * Critical findings get the red band; the rest an amber one, so red keeps its
 * meaning. They sit above the form and its context (on phones too), and the
 * same readings are marked in the vitals and vision summaries below.
 * Shows nothing when there are none (or nothing is recorded yet).
 */
const props = defineProps<{ visitId: string, visitDate: string, patient: Pick<SaBaiAPIEndpointsPatientsGetResponse, 'dateOfBirth' | 'gender'> }>()

const { data: vitals } = useVisitVitals(() => props.visitId)
const { data: child } = useVitalsChildVitals(() => vitals.value?.id)
const { data: puberty } = useVitalsPuberty(() => vitals.value?.id)

const { data: eyesight } = useVisitEyesight(() => props.visitId)

const flags = computed(() => clinicalFlags(vitals.value, child.value, flagContextFor(props.patient, props.visitDate)))
const criticalFlags = computed(() => flags.value.filter(f => f.severity === 'critical'))
/** Low-vision findings (NLP, HM, failed checks), with the eyes they were found in; always in the red band. */
const visionFlags = computed(() => {
  const found = lowVisionFindings(eyesight.value)
  return [
    { label: 'No light perception (NLP)', eyes: found.nlp },
    { label: 'Unable to count fingers', eyes: found.noCf },
    { label: 'No hand movement detected', eyes: found.noHm },
    { label: 'Hand movement only (HM)', eyes: found.hm },
  ].filter(f => f.eyes.length > 0).map(f => ({ label: f.label, detail: f.eyes.join(' and ') }))
})
const warningFlags = computed(() => flags.value.filter(f => f.severity === 'warning'))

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
const describe = (list: { label: string, detail?: string }[]) => list.map(f => (f.detail ? `${f.label} (${f.detail})` : f.label)).join(', ')
const criticalSummary = computed(() => describe([...criticalFlags.value, ...visionFlags.value]))
const warningSummary = computed(() => describe(warningFlags.value))
</script>

<template>
  <div v-if="flags.length || visionFlags.length || screening.length" class="flex flex-col gap-2">
    <div
      v-if="criticalFlags.length || visionFlags.length"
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
          {{ criticalSummary }}
        </p>
        <!-- One row of tags: the vision list joins the vitals one (display: contents). -->
        <div class="mt-1 flex flex-wrap gap-1.5" aria-hidden="true">
          <ul v-if="criticalFlags.length" class="contents">
            <li v-for="flag in criticalFlags" :key="flag.label" class="border border-white/60 bg-white/15 px-1.5 py-0.5 text-xs leading-5 font-semibold touch:text-sm">
              {{ flag.label }}<span v-if="flag.detail" class="font-normal text-white/85"> · {{ flag.detail }}</span>
            </li>
          </ul>
          <ul v-if="visionFlags.length" class="contents" data-testid="low-vision-alert">
            <li v-for="flag in visionFlags" :key="flag.label" class="border border-white/60 bg-white/15 px-1.5 py-0.5 text-xs leading-5 font-semibold touch:text-sm">
              {{ flag.label }}<span class="font-normal text-white/85"> · {{ flag.detail }}</span>
            </li>
          </ul>
        </div>
      </div>
    </div>
    <div
      v-if="warningFlags.length"
      role="status"
      class="flex items-start gap-2 border border-warning-border bg-warning-subtle px-3 py-2 text-foreground"
      data-testid="clinical-warnings"
    >
      <PhWarningCircle class="mt-0.5 size-5 shrink-0 text-warning" weight="bold" aria-hidden="true" />
      <div class="min-w-0">
        <p class="text-sm font-bold text-warning">
          Also note
        </p>
        <p class="sr-only">
          {{ warningSummary }}
        </p>
        <ul class="mt-1 flex flex-wrap gap-1.5" aria-hidden="true">
          <li v-for="flag in warningFlags" :key="flag.label" class="border border-warning-border bg-white/60 px-1.5 py-0.5 text-xs leading-5 font-semibold touch:text-sm">
            {{ flag.label }}<span v-if="flag.detail" class="font-normal"> · {{ flag.detail }}</span>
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
