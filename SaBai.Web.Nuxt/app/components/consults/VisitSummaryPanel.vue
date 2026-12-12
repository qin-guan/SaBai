<script setup lang="ts">
import { FLAGGED_CELL_CLASSES, FLAGGED_TEXT_CLASSES } from '~/components/app/FlagNote.vue'
import type { SaBaiAPIEndpointsPatientsGetResponse } from '@sabai/sdk/types'
import type { FlagVitalsField } from '~/utils/clinicalFlags'
import { clinicalFlags, flaggedVitalMarks, flagContextFor } from '~/utils/clinicalFlags'

/**
 * Read-only vitals and vision for the visit, shown beside the consult form,
 * with the remarks entered at registration / check-in. Reference panels: they
 * step back from the form, and their values are lighter than its inputs.
 * Values flagged by the clinical alerts (ClinicalFlags, above the form) are
 * marked in the grid the same way the vitals and vision forms mark them on entry:
 * tinted, bold, with a result flag after the value (H / L, HH / LL when critical).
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
// The panel can switch visits without remounting: each visit's first load shows, refetches do not (see useFirstLoad).
const showLoading = useFirstLoad(() => vitalsQuery.isLoading.value || eyesightQuery.isLoading.value, () => props.visitId)

// Marks come from the same flags as the alert bands, so the thresholds live in one place.
const { data: child } = useVitalsChildVitals(() => vitals.value?.id)
const flagged = computed(() => flaggedVitalMarks(clinicalFlags(vitals.value, child.value, flagContextFor(props.patient, props.visitDate))))

// Growth chart (NCHS, 2-18 years), as on the vitals form, plotting this visit's readings.
const patientAgeMonths = computed(() => ageInMonths(props.patient.dateOfBirth, props.visitDate))
const patientAge = computed(() => Math.floor(patientAgeMonths.value / 12))
const showChart = computed(() => !!vitals.value && patientAge.value >= 2 && patientAge.value <= 18)
const chartHeight = computed(() => (vitals.value?.height != null ? Number(vitals.value.height) : null))
const chartWeight = computed(() => (vitals.value?.weight != null ? Number(vitals.value.weight) : null))

const show = (v: unknown) => (v === null || v === undefined || v === '' || v === '-' ? '-' : String(v))

type SummaryRow = { label: string, value: unknown, unit?: string, field?: FlagVitalsField }

/** Value with its unit, or the dash for a missing reading. */
const display = (row: SummaryRow) => {
  const text = show(row.value)
  return row.unit && text !== '-' ? `${text} ${row.unit}` : text
}
/** The text split before its last word, so a result flag wraps together with that word and never alone. */
const splitLastWord = (text: string) => {
  const at = text.lastIndexOf(' ') + 1
  return [text.slice(0, at), text.slice(at)] as const
}
const flagOf = (row: SummaryRow) => (row.field ? flagged.value[row.field] : undefined)
const severityOf = (row: SummaryRow) => flagOf(row)?.severity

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
        { label: 'Heart rate', value: v.heartRate, unit: 'bpm', field: 'heartRate' },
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

// A failed vision read must not look like "no findings"; a visit with no vision record (404) is not a failure.
const eyesightFailed = computed(() =>
  eyesightQuery.isError.value && !eyesight.value && !isNoRecordError(eyesightQuery.error.value),
)

const eyeRows = computed(() => {
  const e = eyesight.value
  if (!e)
    return []
  const results = normalizeLowVisionResults(e.lowVisionResults)
  /*
   * A reading is marked when the low-vision findings (the alert band's NLP / HM /
   * failed checks) come from it alone: judged by its answers when recorded,
   * else by its code, exactly as for the whole record.
   */
  const marked = (field: AcuityField | 'rightEyePinhole' | 'leftEyePinhole') => {
    const found = lowVisionFindings(
      field.endsWith('Pinhole')
        ? { [field]: e[field] }
        : { [field]: e[field], lowVisionResults: { [field]: results[field as AcuityField] } },
    )
    return Object.values(found).some(eyes => eyes.length > 0)
  }
  return ([
    ['Right eye', 'rightEyeDegree'],
    ['Left eye', 'leftEyeDegree'],
    ['Right eye after glasses', 'rightEyeDegreeAfterGlasses'],
    ['Left eye after glasses', 'leftEyeDegreeAfterGlasses'],
    ['Right eye pinhole', 'rightEyePinhole'],
    ['Left eye pinhole', 'leftEyePinhole'],
  ] as const).map(([label, field]) => ({ label, value: e[field], flagged: marked(field) }))
})
</script>

<template>
  <StateMessage v-if="showLoading" kind="loading" message="Loading vitals..." />
  <template v-else>
    <AppPanel title="Vitals" tone="reference" flush>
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
          <!-- Group strips of a read-only grid: a table-header step, below the panel title. -->
          <h3 class="border-b border-border bg-stripe px-2 py-1 text-xs font-bold text-foreground touch:text-sm">
            {{ group.title }}
          </h3>
          <dl class="grid grid-cols-2 sm:grid-cols-4">
            <div
              v-for="row in group.rows"
              :key="row.label"
              class="border-r border-b border-border px-2 py-1.5"
              :class="severityOf(row) && FLAGGED_CELL_CLASSES[severityOf(row)!]"
            >
              <dt class="text-xs font-semibold text-muted-foreground touch:text-sm">
                {{ row.label }}
              </dt>
              <dd
                class="text-sm font-semibold tabular-nums touch:text-base"
                :class="severityOf(row) && FLAGGED_TEXT_CLASSES[severityOf(row)!]"
              >
                <template v-if="flagOf(row)">
                  {{ splitLastWord(display(row))[0] }}<span class="whitespace-nowrap">{{ splitLastWord(display(row))[1] }}<FlagMark v-bind="flagOf(row)!" class="ml-1" /></span>
                </template>
                <template v-else>
                  {{ display(row) }}
                </template>
              </dd>
            </div>
          </dl>
        </section>
        <div class="border-b border-border px-2 py-1.5" data-testid="registration-remarks">
          <p class="text-xs font-semibold text-muted-foreground touch:text-sm">
            Registration remarks
          </p>
          <p class="whitespace-pre-wrap">
            {{ show(registrationRemarks) }}
          </p>
        </div>
        <div class="px-2 py-1.5">
          <p class="text-xs font-semibold text-muted-foreground touch:text-sm">
            Additional clinical remarks
          </p>
          <p class="whitespace-pre-wrap">
            {{ show(vitals.others) }}
          </p>
        </div>
      </template>
      <div v-if="!vitals && registrationRemarks" class="border-t border-border px-2 py-1.5" data-testid="registration-remarks">
        <p class="text-xs font-semibold text-muted-foreground touch:text-sm">
          Registration remarks
        </p>
        <p class="whitespace-pre-wrap">
          {{ registrationRemarks }}
        </p>
      </div>
    </AppPanel>
    <AppPanel
      v-if="showChart"
      title="Growth charts"
      description="Height (blue) and weight (red) on the NCHS chart for age and gender."
      tone="reference"
      collapsible
      collapse-key="consult-growth-chart"
    >
      <HeightWeightChart
        :age="patientAge"
        :age-months="patientAgeMonths"
        :height="chartHeight"
        :weight="chartWeight"
        :gender="props.patient.gender === 'female' ? 'female' : 'male'"
      />
    </AppPanel>
    <AppPanel title="Vision" tone="reference" flush>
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
        <!-- Low-vision findings are always critical (they share the red alert band). -->
        <div
          v-for="row in eyeRows"
          :key="row.label"
          class="border-r border-b border-border px-2 py-1.5"
          :class="row.flagged && FLAGGED_CELL_CLASSES.critical"
        >
          <dt class="text-xs font-semibold text-muted-foreground touch:text-sm">
            {{ row.label }}
          </dt>
          <dd class="font-mono text-sm font-semibold touch:text-base" :class="row.flagged && FLAGGED_TEXT_CLASSES.critical">
            <!-- Acuity is not high or low: the mark has no direction ("!!"). -->
            <span class="whitespace-nowrap">{{ show(row.value) }}<FlagMark v-if="row.flagged" severity="critical" class="ml-1 font-sans" /></span>
          </dd>
        </div>
      </dl>
    </AppPanel>
  </template>
</template>
