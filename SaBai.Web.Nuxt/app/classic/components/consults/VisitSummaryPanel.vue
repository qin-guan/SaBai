<script setup lang="ts">
import { computed, h, type FunctionalComponent } from 'vue'
import { useQuery } from '@tanstack/vue-query'
import {
  saBaiAPIEndpointsEyesightGetByVisitGetEndpointQueryOptions,
  saBaiAPIEndpointsVitalsGetByVisitGetEndpointQueryOptions,
} from '#classic/sdk-hooks'
import type { SaBaiAPIDomainGenderKey } from '@sabai/sdk/types'
import { apiConfig } from '~/classic/lib/api/config'
import { getApiErrorStatus } from '~/classic/lib/api/errors'
import ClinicalFlagsPanel from '~/classic/components/consults/ClinicalFlagsPanel.vue'
import LoadingSpinner from '~/classic/components/LoadingSpinner.vue'
import { TextNodes } from '~/classic/components/scanFace/textNodes'
import {
  computeBmi,
  formatBloodPressure,
  formatDiabetes,
} from '~/classic/lib/utils/vitals'

/**
 * A single read-only vitals field
 */
const ReadOnlyField: FunctionalComponent<{
  label: string
  value?: string | number | null
  className?: string
}> = ({ label, value, className = '' }) => {
  const isEmpty =
    value === null || value === undefined || value === '' || value === '-'
  return h('div', { class: className }, [
    h('p', { class: 'mb-1 text-sm font-bold text-slate-900' }, label),
    h(
      'div',
      { class: 'min-h-[2.5rem] rounded bg-slate-100 px-3 py-2 text-sm text-slate-700' },
      isEmpty ? '-' : String(value),
    ),
  ])
}
ReadOnlyField.props = ['label', 'value', 'className']

const DiabetesField: FunctionalComponent<{ value: boolean | null }> = ({ value }) =>
  h('div', [
    h('p', { class: 'mb-1 text-sm font-bold text-slate-900' }, 'Diabetes'),
    h('div', { class: 'min-h-[2.5rem] rounded bg-slate-100 px-3 py-2 text-sm' }, [
      h(
        'span',
        { class: value === true ? 'font-semibold text-red-600' : 'text-slate-700' },
        formatDiabetes(value),
      ),
    ]),
  ])
DiabetesField.props = ['value']

const VitalsGroup: FunctionalComponent<{ title: string }> = ({ title }, { slots }) =>
  h('div', { class: 'space-y-2' }, [
    h('p', { class: 'text-sm font-bold text-slate-600' }, title),
    h('div', { class: 'grid grid-cols-2 gap-4 md:grid-cols-4' }, slots.default?.()),
  ])
VitalsGroup.props = ['title']

/**
 * Read-only panel showing the vitals and vision (eyesight) recorded for a
 * visit, displayed alongside consult form for doctor / medical student to reference.
 */
const props = defineProps<{
  visitId: string
  /** With `patient`, enables the age-based clinical flags (CDC 3rd percentile). */
  visitDate?: Date | string
  registrationRemarks?: string | null
  patient?: { dateOfBirth: Date | string; gender: SaBaiAPIDomainGenderKey }
}>()

const hasVisitId = computed(() => props.visitId.length > 0)

const vitalsQuery = useQuery(
  computed(() => ({
    ...saBaiAPIEndpointsVitalsGetByVisitGetEndpointQueryOptions(
      { path: { visitId: props.visitId } },
      apiConfig,
    ),
    enabled: hasVisitId.value,
    // The API returns an error when the visit has no vitals/eyesight recorded.
    // That is a normal "absent" state, so don't retry.
    retry: false,
  })),
)
const eyesightQuery = useQuery(
  computed(() => ({
    ...saBaiAPIEndpointsEyesightGetByVisitGetEndpointQueryOptions(
      { path: { visitId: props.visitId } },
      apiConfig,
    ),
    enabled: hasVisitId.value,
    retry: false,
  })),
)
const vitalsLoading = vitalsQuery.isLoading
const eyesightLoading = eyesightQuery.isLoading

// A missing record surfaces as a request error; treat it as "no data".
const vitals = computed(() => vitalsQuery.data.value ?? null)
const eyesight = computed(() => eyesightQuery.data.value ?? null)
// A 404 means "no vision recorded"; any other error means we could not check.
const eyesightError = computed(
  () =>
    eyesightQuery.isError.value &&
    getApiErrorStatus(eyesightQuery.error.value) !== 404,
)

const lowVision = computed(() => eyesight.value?.lowVisionResults)
// A reading with independent answers is judged by the answers; legacy records
// (no answers) fall back to the acuity code.
const eyes = computed(() => {
  const lv = lowVision.value
  const e = eyesight.value
  return [
    {
      label: 'Right eye',
      answers: [lv?.rightEyeDegree, lv?.rightEyeDegreeAfterGlasses],
      readings: [
        lv?.rightEyeDegree ? null : e?.rightEyeDegree,
        e?.rightEyePinhole,
        lv?.rightEyeDegreeAfterGlasses ? null : e?.rightEyeDegreeAfterGlasses,
      ],
    },
    {
      label: 'Left eye',
      answers: [lv?.leftEyeDegree, lv?.leftEyeDegreeAfterGlasses],
      readings: [
        lv?.leftEyeDegree ? null : e?.leftEyeDegree,
        e?.leftEyePinhole,
        lv?.leftEyeDegreeAfterGlasses ? null : e?.leftEyeDegreeAfterGlasses,
      ],
    },
  ]
})
const hasReading = (code: string) =>
  eyes.value.filter(({ readings }) =>
    readings.some((value) => value?.trim().toUpperCase() === code),
  )
const nlpEyes = computed(() =>
  eyes.value.filter(
    ({ readings, answers }) =>
      answers.some((answer) => answer?.light === false) ||
      readings.some((value) => value?.trim().toUpperCase() === 'NLP'),
  ),
)
const hmEyes = computed(() => hasReading('HM'))
const noCfEyes = computed(() =>
  eyes.value.filter(({ answers }) => answers.some((answer) => answer?.fingers === false)),
)
const noHmEyes = computed(() =>
  eyes.value.filter(({ answers }) => answers.some((answer) => answer?.hand === false)),
)

const bloodPressure = computed(() =>
  formatBloodPressure(vitals.value?.systolic, vitals.value?.diastolic),
)
</script>

<template>
  <LoadingSpinner
    v-if="vitalsLoading || eyesightLoading"
    message="Loading vitals..."
    className="p-6"
  />
  <div v-else class="space-y-8">
    <ClinicalFlagsPanel
      v-if="patient"
      :vitals="vitals"
      :visitDate="visitDate ?? new Date()"
      :patient="patient"
    />

    <div
      v-if="nlpEyes.length > 0 || hmEyes.length > 0 || noCfEyes.length > 0 || noHmEyes.length > 0"
      role="alert"
      class="rounded-lg border border-red-300 bg-red-50 px-4 py-3 font-semibold text-red-800"
    >
      <p v-if="nlpEyes.length > 0">
        <TextNodes :parts="['No light perception (NLP):', ' ', nlpEyes.map(({ label }) => label).join(' and '), '.']" />
      </p>
      <p v-if="noCfEyes.length > 0">
        <TextNodes :parts="['Unable to count fingers:', ' ', noCfEyes.map(({ label }) => label).join(' and '), '.']" />
      </p>
      <p v-if="noHmEyes.length > 0">
        <TextNodes :parts="['No hand movement detected:', ' ', noHmEyes.map(({ label }) => label).join(' and '), '.']" />
      </p>
      <p v-if="hmEyes.length > 0">
        <TextNodes :parts="['Hand movement only (HM):', ' ', hmEyes.map(({ label }) => label).join(' and '), '.']" />
      </p>
    </div>

    <section class="space-y-4">
      <h2 class="text-base font-bold text-slate-900">Vitals</h2>
      <p v-if="vitals === null" class="text-sm text-slate-500">
        No vitals recorded for this visit.
      </p>
      <div v-else class="space-y-4">
        <VitalsGroup title="Anthropometric">
          <ReadOnlyField label="Height" :value="vitals?.height" />
          <ReadOnlyField label="Weight" :value="vitals?.weight" />
          <ReadOnlyField
            label="BMI"
            :value="
              computeBmi(
                vitals?.height != null ? String(vitals.height) : null,
                vitals?.weight != null ? String(vitals.weight) : null,
              )
            "
          />
        </VitalsGroup>

        <VitalsGroup title="Cardiovascular / General">
          <ReadOnlyField label="BP (mmHg)" :value="bloodPressure" />
          <ReadOnlyField label="Heart Rate" :value="vitals?.heartRate" />
          <ReadOnlyField label="Temperature" :value="vitals?.temperature" />
          <ReadOnlyField label="Hemocue Hb" :value="vitals?.hemocueCount" />
        </VitalsGroup>

        <VitalsGroup title="Metabolic">
          <ReadOnlyField label="Non-Fasting BG" :value="vitals?.bloodGlucoseNonFasting" />
          <ReadOnlyField label="Fasting BG" :value="vitals?.bloodGlucoseFasting" />
          <ReadOnlyField label="HbA1c" :value="vitals?.hba1c" />
          <DiabetesField :value="vitals?.diabetesMellitus ?? null" />
        </VitalsGroup>
      </div>

      <div class="space-y-4">
        <ReadOnlyField
          label="Registration Remarks"
          :value="registrationRemarks"
          className="w-full"
        />
        <ReadOnlyField
          label="Additional Clinical Remarks"
          :value="vitals?.others"
          className="w-full"
        />
      </div>
    </section>

    <!-- Eyesight / Vision section -->
    <section class="space-y-4">
      <h2 class="text-base font-bold text-slate-900">Vision</h2>
      <p v-if="eyesightError" role="alert" class="font-semibold text-red-800">
        Unable to load vision records. HM/NLP findings could not be checked.
      </p>
      <p v-else-if="eyesight === null" class="text-sm text-slate-500">
        No vision recorded for this visit.
      </p>
      <div v-else class="grid grid-cols-2 gap-4 md:grid-cols-4">
        <ReadOnlyField label="Right Eye" :value="eyesight?.rightEyeDegree" />
        <ReadOnlyField label="Left Eye" :value="eyesight?.leftEyeDegree" />
        <ReadOnlyField
          label="Right Eye After Glasses"
          :value="eyesight?.rightEyeDegreeAfterGlasses"
        />
        <ReadOnlyField
          label="Left Eye After Glasses"
          :value="eyesight?.leftEyeDegreeAfterGlasses"
        />
        <ReadOnlyField label="Right Eye Pinhole" :value="eyesight?.rightEyePinhole" />
        <ReadOnlyField label="Left Eye Pinhole" :value="eyesight?.leftEyePinhole" />
      </div>
    </section>
  </div>
</template>
