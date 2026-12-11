<script setup lang="ts">
import { computed, onMounted, watch as vueWatch } from 'vue'
import { useFirstLoad } from '~/composables/useFirstLoad'
import { useQuery, useMutation, useQueryClient } from '@tanstack/vue-query'
import {
  saBaiAPIEndpointsVitalsGetByVisitGetEndpointQueryOptions,
  saBaiAPIEndpointsVitalsGetByVisitGetEndpointQueryKey,
  saBaiAPIEndpointsVitalsCreatePostEndpointMutationOptions,
  saBaiAPIEndpointsVitalsUpdateByVisitPatchEndpointMutationOptions,
} from '#classic/sdk-hooks'
import { withNoRecordAsNull } from '~/utils/apiErrors'
import type { SaBaiAPIDomainGenderKey } from '@sabai/sdk/types'
import { useFormContext, useWatch } from '~/classic/lib/form'
import { apiConfig } from '~/classic/lib/api/config'
import { getApiErrorMessage } from '~/classic/lib/api/errors'
import LoadingSpinner from '~/classic/components/LoadingSpinner.vue'
import RHFInput from '~/classic/components/interactive/RHF/RHFInput.vue'
import RHFRadio from '~/classic/components/interactive/RHF/RHFRadio.vue'
import RHFTextArea from '~/classic/components/interactive/RHF/RHFTextArea.vue'
import Button from '~/classic/components/interactive/Button/Button.vue'
import toast from '~/classic/lib/toast'
import FormSection from '~/classic/components/interactive/inputs/FormSection.vue'
import HeightWeightChart from '~/classic/components/vitals/HeightWeightChart.vue'
import FlagBadge from '~/classic/components/vitals/FlagBadge.vue'
import { HiExclamationTriangle } from '~/classic/icons'
import type { VitalsFormInput, VitalsFormOutput } from '~/classic/lib/validation/vitals'
import {
  collectVitalClinicalFlags,
  hasLowHeightAndWeight,
  isBloodPressureFlag,
  isHeartRateFlag,
} from '~/classic/lib/utils/vitals'

// `VitalsForm` of SaBai.Web's pages/vitals/[id]/index.tsx.
const props = defineProps<{
  visitId: string
  visitDate: Date | string
  patient: { dateOfBirth: Date | string; gender: SaBaiAPIDomainGenderKey }
}>()

const { reset, handleSubmit, control, formState } = useFormContext<
  VitalsFormInput,
  unknown,
  VitalsFormOutput
>()
// React destructures `formState: { isDirty }` on render, which subscribes the form to it.
void formState.isDirty

const heightValue = useWatch({ control, name: 'height' })
const weightValue = useWatch({ control, name: 'weight' })

const patientAge = computed(() => {
  const atDate = new Date(props.visitDate)
  const dob = new Date(props.patient.dateOfBirth)
  return Math.floor((atDate.getTime() - dob.getTime()) / (365.25 * 24 * 60 * 60 * 1000))
})

const chartHeight = computed(() =>
  heightValue.value ? parseFloat(String(heightValue.value)) : null,
)
const chartWeight = computed(() =>
  weightValue.value ? parseFloat(String(weightValue.value)) : null,
)
const showChart = computed(() => patientAge.value >= 2 && patientAge.value <= 18)
const lowHeightAndWeight = computed(() =>
  hasLowHeightAndWeight(chartHeight.value, chartWeight.value),
)

const systolicValue = useWatch({ control, name: 'systolic' })
const diastolicValue = useWatch({ control, name: 'diastolic' })
const temperatureValue = useWatch({ control, name: 'temperature' })
const heartRateValue = useWatch({ control, name: 'heartRate' })
const toNumber = (value: unknown) => (value == null || value === '' ? null : Number(value))

const clinicalFlags = computed(() =>
  collectVitalClinicalFlags({
    systolic: toNumber(systolicValue.value),
    diastolic: toNumber(diastolicValue.value),
    temperature: toNumber(temperatureValue.value),
    heartRate: toNumber(heartRateValue.value),
    height: chartHeight.value,
    weight: chartWeight.value,
    dateOfBirth: props.patient.dateOfBirth,
    gender: props.patient.gender,
    asOf: new Date(props.visitDate),
  }),
)
const bloodPressureFlags = computed(() => clinicalFlags.value.filter(isBloodPressureFlag))
const heartRateFlags = computed(() => clinicalFlags.value.filter(isHeartRateFlag))
const otherClinicalFlags = computed(() =>
  clinicalFlags.value.filter((flag) => !isBloodPressureFlag(flag) && !isHeartRateFlag(flag)),
)

// Fetch the visit's vitals. The API responds 400 when the visit has no vitals
// yet; that is an expected "empty form" state, so disable retries and let the
// error fall through to a blank form.
const { data: vitalData, isLoading: vitalsQueryLoading } = useQuery(
  computed(() => ({
    ...withNoRecordAsNull(saBaiAPIEndpointsVitalsGetByVisitGetEndpointQueryOptions(
      { path: { visitId: props.visitId } },
      apiConfig,
    )),
    enabled: !!props.visitId,
    retry: false,
  })),
)

// Only the first load replaces the form with the spinner and loads the record into it. A refetch with no
// data (a failed lookup) turns isLoading on again; reacting to that would remount the form and reset what
// was typed (see useFirstLoad). Later changes to the record itself still reload the form.
const vitalsLoading = useFirstLoad(vitalsQueryLoading, () => props.visitId)

const queryClient = useQueryClient()

const createVitalsMutation = useMutation({
  ...saBaiAPIEndpointsVitalsCreatePostEndpointMutationOptions(apiConfig),
  onSuccess: () => {
    queryClient.invalidateQueries({
      queryKey: saBaiAPIEndpointsVitalsGetByVisitGetEndpointQueryKey({
        path: { visitId: props.visitId },
      }),
    })
    toast.success('Vitals saved successfully!')
  },
  onError: (error) => {
    toast.error(getApiErrorMessage(error, 'Failed to save vitals.'))
  },
})

const updateVitalsMutation = useMutation({
  ...saBaiAPIEndpointsVitalsUpdateByVisitPatchEndpointMutationOptions(apiConfig),
  onSuccess: () => {
    queryClient.invalidateQueries({
      queryKey: saBaiAPIEndpointsVitalsGetByVisitGetEndpointQueryKey({
        path: { visitId: props.visitId },
      }),
    })
    toast.success('Vitals saved successfully!')
  },
  onError: (error) => {
    toast.error(getApiErrorMessage(error, 'Failed to save vitals.'))
  },
})
const createPending = createVitalsMutation.isPending
const updatePending = updateVitalsMutation.isPending

// React: useEffect(..., [vitalData, vitalsLoading, reset, visitId])
const syncForm = () => {
  if (vitalData.value) {
    reset({
      ...vitalData.value,
      visitSelect: props.visitId.toString(), // Keeps the dropdown populated with the active data
    })
  } else if (!vitalsLoading.value) {
    reset({
      height: '',
      weight: '',
      temperature: '',
      systolic: '',
      diastolic: '',
      heartRate: '',
      hemocueCount: '',
      diabetesMellitus: null,
      urineTest: '',
      bloodGlucoseNonFasting: '',
      bloodGlucoseFasting: '',
      hba1c: '',
      others: '',
      visitSelect: props.visitId.toString(), // Keeps the dropdown populated for new records
    })
  }
}
onMounted(syncForm)
vueWatch([vitalData, vitalsLoading, () => props.visitId], syncForm, { flush: 'post' })

const onSubmit = (data: VitalsFormOutput) => {
  if (!formState.isDirty) {
    toast('No form field changed!')
    return
  }

  // `data` is already parsed by the schema: blank number inputs are `null`
  // and an explicit 0 stays 0. The API expects JSON numbers.
  // TODO: the PATCH endpoint only applies non-null fields, so clearing an
  // already-saved measurement cannot be persisted (the previous value stays).
  const visitId = props.visitId
  const payload = {
    visitId: visitId,
    height: data.height ?? null,
    weight: data.weight ?? null,
    temperature: data.temperature ?? null,
    systolic: data.systolic ?? null,
    diastolic: data.diastolic ?? null,
    heartRate: data.heartRate ?? null,
    hemocueCount: data.hemocueCount ?? null,
    diabetesMellitus: data.diabetesMellitus ?? null,
    urineTest: data.urineTest || null,
    bloodGlucoseNonFasting: data.bloodGlucoseNonFasting ?? null,
    bloodGlucoseFasting: data.bloodGlucoseFasting ?? null,
    hba1c: data.hba1c ?? null,
    others: data.others || null,
  }

  if (!vitalData.value) {
    createVitalsMutation.mutate({ body: payload })
  } else {
    updateVitalsMutation.mutate({ path: { visitId }, body: payload })
  }
}
</script>

<template>
  <LoadingSpinner v-if="vitalsLoading" message="Loading Vitals" className="p-12" />

  <form
    v-else
    :class="[
      'grid grid-cols-1 gap-6',
      showChart && 'min-[1128px]:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]',
    ]"
    @submit="handleSubmit(onSubmit)($event)"
  >
    <!-- Body measurements -->
    <FormSection title="Body Measurements" description="General physical measurements.">
      <div class="grid grid-cols-1 md:grid-cols-3 gap-6">
        <RHFInput name="height" label="Height (cm)" type="number" step="0.1" />
        <RHFInput name="weight" label="Weight (kg)" type="number" step="0.01" />
        <RHFInput name="temperature" label="Body Temperature (°C)" type="number" step="0.1" />
      </div>
      <div
        v-if="showChart && lowHeightAndWeight"
        role="alert"
        class="mt-4 flex items-center gap-2 text-sm text-warning"
      >
        <HiExclamationTriangle aria-hidden="true" class="h-4 w-4" />
        Height and weight are both below the growth chart range. Please
        review these measurements.
      </div>
      <div v-if="otherClinicalFlags.length > 0" class="mt-4 flex flex-wrap items-center gap-2">
        <FlagBadge v-for="flag in otherClinicalFlags" :key="flag.id" :flag="flag" />
      </div>
    </FormSection>

    <!-- Growth chart: below Body Measurements on narrow screens, pinned in a
         side column spanning every form row on wide screens, offset below the
         sticky patient search bar. -->
    <div
      v-if="showChart"
      class="min-[1128px]:col-start-2 min-[1128px]:row-start-1 min-[1128px]:row-span-6 self-start min-[1128px]:sticky min-[1128px]:top-20"
      data-growth-chart="true"
    >
      <FormSection
        title="Growth Charts"
        description="Height (blue) and weight (red) plotted on the NCHS growth chart for this patient's age and gender."
      >
        <HeightWeightChart
          :age="patientAge"
          :height="chartHeight"
          :weight="chartWeight"
          :gender="patient.gender"
        />
      </FormSection>
    </div>

    <!-- Cardiovascular -->
    <FormSection title="Cardiovascular" description="Blood pressure and heart rate readings.">
      <div class="grid grid-cols-1 md:grid-cols-3 gap-6">
        <RHFInput name="systolic" label="Systolic Blood Pressure (mmHg)" type="number" />
        <RHFInput name="diastolic" label="Diastolic Blood Pressure (mmHg)" type="number" />
        <RHFInput name="heartRate" label="Heart Rate (BPM)" type="number" />
      </div>

      <div v-for="flag in bloodPressureFlags" :key="flag.id" class="mt-4 flex items-center gap-2">
        <FlagBadge :flag="flag" />
        <span class="text-xs text-text-muted">{{ flag.detail }}</span>
      </div>

      <div v-for="flag in heartRateFlags" :key="flag.id" class="mt-4 flex items-center gap-2">
        <FlagBadge :flag="flag" />
        <span class="text-xs text-text-muted">{{ flag.detail }}</span>
      </div>
    </FormSection>

    <!-- Blood & metabolic -->
    <FormSection
      title="Blood &amp; Metabolic"
      description="Blood glucose, haemoglobin and diabetes status."
    >
      <div class="grid grid-cols-1 md:grid-cols-2 gap-6">
        <RHFInput
          name="bloodGlucoseFasting"
          label="Fasting Blood Glucose (mmol/L)"
          type="number"
          step="0.01"
        />
        <RHFInput
          name="bloodGlucoseNonFasting"
          label="Non-Fasting Blood Glucose (mmol/L)"
          type="number"
          step="0.01"
        />
        <RHFInput name="hba1c" label="HbA1c Level (%)" type="number" step="0.01" />
        <RHFInput
          name="hemocueCount"
          label="Hemocue Hemoglobin Count (g/dL)"
          type="number"
          step="0.01"
        />
      </div>
      <div class="mt-6">
        <RHFRadio
          name="diabetesMellitus"
          label="History of Diabetes Mellitus?"
          :radioOptions="[
            { label: 'Yes', value: true },
            { label: 'No', value: false },
          ]"
        />
      </div>
    </FormSection>

    <!-- Urinalysis is hidden; a saved urine test is still loaded and kept. -->

    <!-- Additional remarks -->
    <FormSection title="Additional Remarks" description="Any additional clinical notes.">
      <RHFTextArea name="others" label="Additional Clinical Remarks" :rows="3" />
    </FormSection>

    <div class="flex justify-end pt-2">
      <div class="w-full md:w-44">
        <Button
          type="submit"
          title="Save Records"
          colour="emerald"
          :loading="createPending || updatePending"
        />
      </div>
    </div>
  </form>
</template>
