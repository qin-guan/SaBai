<script setup lang="ts">
import { PhWarning } from '@phosphor-icons/vue'
import type { SaBaiAPIEndpointsPatientsGetResponse } from '@sabai/sdk/types'
import type { FlagVitalsField } from '~/utils/clinicalFlags'
import { clinicalFlags, flaggedVitalFields, flagContextFor } from '~/utils/clinicalFlags'

/**
 * Read-only vitals and vision for the visit, shown beside the consult form,
 * with the remarks entered at registration / check-in. Values flagged by the
 * clinical alerts are marked in the grid too.
 */
const props = defineProps<{
  patientId: string
  visitId: string
  registrationRemarks?: string | null
  patient: Pick<SaBaiAPIEndpointsPatientsGetResponse, 'dateOfBirth' | 'gender'>
  visitDate: string
}>()

// Visits cached before the field existed have none.
const registrationRemarks = computed(() => registrationRemarksOf({ registrationRemarks: props.registrationRemarks }))

const vitalsQuery = useVisitVitals(() => props.visitId)
const eyesightQuery = useVisitEyesight(() => props.visitId)
const vitals = computed(() => vitalsQuery.data.value ?? null)
const eyesight = computed(() => eyesightQuery.data.value ?? null)

// Marks come from the same flags as the alert bands, so the thresholds live in one place.
const { data: child } = useVitalsChildVitals(() => vitals.value?.id)
const flagged = computed(() => flaggedVitalFields(clinicalFlags(vitals.value, child.value, flagContextFor(props.patient, props.visitDate))))

const show = (v: unknown) => (v === null || v === undefined || v === '' || v === '-' ? '-' : String(v))

type SummaryRow = { label: string, value: unknown, unit?: string, field?: FlagVitalsField }

/** Value with its unit, or the dash for a missing reading. */
const display = (row: SummaryRow) => {
  const text = show(row.value)
  return row.unit && text !== '-' ? `${text} ${row.unit}` : text
}
const severityOf = (row: SummaryRow) => (row.field ? flagged.value[row.field] : undefined)

/** Vitals grouped as on the vitals form; flagged readings are marked by severity. */
const vitalGroups = computed<{ title: string, rows: SummaryRow[] }[]>(() => {
  const v = vitals.value
  if (!v)
    return []
  return [
    {
      title: 'Anthropometric',
      rows: [
        { label: 'Height', value: v.height, unit: 'cm', field: 'height' },
        { label: 'Weight', value: v.weight, unit: 'kg', field: 'weight' },
        { label: 'BMI', value: computeBmi(v.height != null ? String(v.height) : null, v.weight != null ? String(v.weight) : null), unit: 'kg/m²' },
      ],
    },
    {
      title: 'Cardiovascular / general',
      rows: [
        { label: 'Blood pressure', value: formatBloodPressure(v.systolic, v.diastolic), unit: 'mmHg', field: 'bloodPressure' },
        { label: 'Heart rate', value: v.heartRate, unit: 'bpm' },
        { label: 'Body temperature', value: v.temperature, unit: '°C', field: 'temperature' },
        { label: 'Hemocue hemoglobin count', value: v.hemocueCount, unit: 'g/dL', field: 'hemocueCount' },
      ],
    },
    {
      title: 'Metabolic',
      rows: [
        { label: 'Non-fasting blood glucose', value: v.bloodGlucoseNonFasting, unit: 'mmol/L', field: 'bloodGlucoseNonFasting' },
        { label: 'Fasting blood glucose', value: v.bloodGlucoseFasting, unit: 'mmol/L', field: 'bloodGlucoseFasting' },
        { label: 'HbA1c', value: v.hba1c, unit: '%', field: 'hba1c' },
        { label: 'Diabetes mellitus?', value: formatDiabetes(v.diabetesMellitus ?? null), field: 'diabetesMellitus' },
      ],
    },
  ]
})

// Readings with recorded low-vision answers are judged by those answers, older ones by their code.
const findings = computed(() => lowVisionFindings(eyesight.value))
const nlpEyes = computed(() => findings.value.nlp)
const hmEyes = computed(() => findings.value.hm)
const noCfEyes = computed(() => findings.value.noCf)
const noHmEyes = computed(() => findings.value.noHm)
// A failed vision read must not look like "no findings"; a visit with no vision record (404) is not a failure.
const eyesightFailed = computed(() =>
  eyesightQuery.isError.value && !eyesight.value && !isNoRecordError(eyesightQuery.error.value),
)

const eyeRows = computed(() => {
  const e = eyesight.value
  if (!e)
    return []
  return [
    { label: 'Right eye', value: e.rightEyeDegree },
    { label: 'Left eye', value: e.leftEyeDegree },
    { label: 'Right eye after glasses', value: e.rightEyeDegreeAfterGlasses },
    { label: 'Left eye after glasses', value: e.leftEyeDegreeAfterGlasses },
    { label: 'Right eye pinhole', value: e.rightEyePinhole },
    { label: 'Left eye pinhole', value: e.leftEyePinhole },
  ]
})
</script>

<template>
  <StateMessage v-if="vitalsQuery.isLoading.value || eyesightQuery.isLoading.value" kind="loading" message="Loading vitals..." />
  <template v-else>
    <div
      v-if="nlpEyes.length || hmEyes.length || noCfEyes.length || noHmEyes.length"
      role="alert"
      data-testid="low-vision-alert"
      class="border border-destructive/40 bg-destructive/10 px-3 py-2 font-semibold text-destructive"
    >
      <p v-if="nlpEyes.length">
        No light perception (NLP): {{ nlpEyes.join(' and ') }}.
      </p>
      <p v-if="noCfEyes.length">
        Unable to count fingers: {{ noCfEyes.join(' and ') }}.
      </p>
      <p v-if="noHmEyes.length">
        No hand movement detected: {{ noHmEyes.join(' and ') }}.
      </p>
      <p v-if="hmEyes.length">
        Hand movement only (HM): {{ hmEyes.join(' and ') }}.
      </p>
    </div>
    <AppPanel title="Vitals" flush>
      <template #actions>
        <NuxtLink
          :to="paths.vitalsDetail(props.patientId, props.visitId)"
          class="text-xs font-semibold text-primary hover:underline touch:text-sm"
        >
          {{ vitals ? 'Edit vitals →' : 'Record vitals →' }}
        </NuxtLink>
      </template>
      <StateMessage v-if="!vitals" message="No vitals recorded for this visit." />
      <template v-else>
        <section v-for="group in vitalGroups" :key="group.title" :aria-label="group.title">
          <h3 class="border-b border-border bg-muted/40 px-2 py-1 text-xs touch:text-xs font-semibold uppercase tracking-wide text-foreground">
            {{ group.title }}
          </h3>
          <dl class="grid grid-cols-2 sm:grid-cols-4">
            <div v-for="row in group.rows" :key="row.label" class="border-r border-b border-border px-2 py-1.5">
              <dt class="text-xs touch:text-xs font-semibold text-muted-foreground">
                {{ row.label }}
              </dt>
              <dd
                class="text-base font-semibold tabular-nums touch:text-lg"
                :class="{ 'font-bold text-destructive': severityOf(row) === 'critical', 'font-bold text-warning': severityOf(row) === 'warning' }"
              >
                <PhWarning v-if="severityOf(row)" class="mr-0.5 inline size-4 align-text-bottom" weight="bold" aria-hidden="true" />
                <span v-if="severityOf(row)" class="sr-only">{{ severityOf(row) === 'critical' ? 'critical' : 'abnormal' }}: </span>
                {{ display(row) }}
              </dd>
            </div>
          </dl>
        </section>
        <div class="border-b border-border px-2 py-1.5">
          <p class="text-xs touch:text-xs font-semibold text-muted-foreground">
            Urinalysis diagnostics
          </p>
          <p class="whitespace-pre-wrap">
            {{ show(vitals.urineTest) }}
          </p>
        </div>
        <div class="border-b border-border px-2 py-1.5" data-testid="registration-remarks">
          <p class="text-xs touch:text-xs font-semibold text-muted-foreground">
            Registration remarks
          </p>
          <p class="whitespace-pre-wrap">
            {{ show(registrationRemarks) }}
          </p>
        </div>
        <div class="px-2 py-1.5">
          <p class="text-xs touch:text-xs font-semibold text-muted-foreground">
            Additional clinical remarks
          </p>
          <p class="whitespace-pre-wrap">
            {{ show(vitals.others) }}
          </p>
        </div>
      </template>
      <div v-if="!vitals && registrationRemarks" class="border-t border-border px-2 py-1.5" data-testid="registration-remarks">
        <p class="text-xs touch:text-xs font-semibold text-muted-foreground">
          Registration remarks
        </p>
        <p class="whitespace-pre-wrap">
          {{ registrationRemarks }}
        </p>
      </div>
    </AppPanel>
    <AppPanel title="Vision" flush>
      <template #actions>
        <NuxtLink
          :to="paths.visionUpdateGlasses(props.patientId, props.visitId)"
          class="text-xs font-semibold text-primary hover:underline touch:text-sm"
        >
          {{ eyesight ? 'Edit vision →' : 'Record vision →' }}
        </NuxtLink>
      </template>
      <StateMessage v-if="eyesightFailed" kind="error" message="Couldn't load the vision record, so HM and NLP findings can't be checked." />
      <StateMessage v-else-if="!eyesight" message="No vision recorded for this visit." />
      <dl v-else class="grid grid-cols-2 sm:grid-cols-4">
        <div v-for="row in eyeRows" :key="row.label" class="border-r border-b border-border px-2 py-1.5">
          <dt class="text-xs touch:text-xs font-semibold text-muted-foreground">
            {{ row.label }}
          </dt>
          <dd class="font-mono text-base font-semibold touch:text-lg">
            {{ show(row.value) }}
          </dd>
        </div>
      </dl>
    </AppPanel>
  </template>
</template>
