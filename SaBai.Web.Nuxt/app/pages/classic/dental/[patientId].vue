<script setup lang="ts">
import { computed, watch } from 'vue'
import { useQuery } from '@tanstack/vue-query'
import {
  saBaiAPIEndpointsPatientsGetEndpointQueryOptions,
  saBaiAPIEndpointsPatientsVisitsGetEndpointQueryOptions,
} from '#classic/sdk-hooks'
import { FormProvider, useForm, useWatch } from '~/classic/lib/form'
import { apiConfig } from '~/classic/lib/api/config'
import PatientTopMenuLayout from '~/classic/components/layouts/PatientTopMenuLayout.vue'
import { paths } from '~/classic/utils/paths'
import Breadcrumbs from '~/classic/components/Breadcrumbs.vue'
import LoadingSpinner from '~/classic/components/LoadingSpinner.vue'
import RHFDropdown from '~/classic/components/interactive/RHF/RHFDropdown.vue'
import DentalForm from '~/classic/components/dental/DentalForm.vue'
import { formatVisitDate } from '~/classic/lib/utils/visit'
import { formatPatientNameWithId } from '~/classic/lib/utils/patient'
import PatientPageHeading from '~/classic/components/patient/PatientPageHeading.vue'

definePageMeta({ layout: 'classic' })

const route = useRoute()
const patientId = computed(
  () => (route.params as { patientId?: string }).patientId,
)
const visitMethods = useForm<{ visitSelect: string }>()
const { setValue } = visitMethods

const { data: patient, isLoading: patientLoading } = useQuery(
  computed(() => ({
    ...saBaiAPIEndpointsPatientsGetEndpointQueryOptions(
      { path: { id: String(patientId.value) } },
      apiConfig,
    ),
    enabled: !!patientId.value,
  })),
)

const { data: visitsData, isLoading: visitsLoading } = useQuery(
  computed(() => ({
    ...saBaiAPIEndpointsPatientsVisitsGetEndpointQueryOptions(
      { path: { patientId: String(patientId.value) } },
      apiConfig,
    ),
    enabled: !!patientId.value,
  })),
)
const visits = computed(() => visitsData.value?.visits)

const selectedVisitValue = useWatch({
  control: visitMethods.control,
  name: 'visitSelect',
})

// Default to the most recent visit, which is where the dental station records.
watch(
  visits,
  () => {
    const list = visits.value
    if (list && list.length > 0 && !visitMethods.getValues('visitSelect')) {
      const latest = [...list].sort(
        (a, b) => new Date(b.date).getTime() - new Date(a.date).getTime(),
      )[0]!
      setValue('visitSelect', latest.id.toString())
    }
  },
  { immediate: true, flush: 'post' },
)

const selectedVisit = computed(() =>
  selectedVisitValue.value
    ? visits.value?.find((v) => v.id.toString() === selectedVisitValue.value)
    : null,
)
</script>

<template>
  <PatientTopMenuLayout :get-patient-link="paths.dentalDetail">
    <LoadingSpinner
      v-if="patientLoading || visitsLoading"
      message="Loading patient and visits..."
      className="p-12"
    />
    <div v-else-if="!patient" class="p-8 text-center font-semibold text-red-500">
      Patient not found
    </div>
    <div v-else class="min-h-screen flex-1 bg-slate-50 p-4 sm:p-8">
      <div class="mx-auto w-full max-w-5xl">
        <Breadcrumbs
          :items="[
            { label: 'Home', href: paths.home() },
            { label: 'Dental', href: paths.dental() },
            { label: formatPatientNameWithId(patient.displayId, patient.name) },
          ]"
        />

        <PatientPageHeading
          :patientId="patient.id"
          :hasPhoto="patient.hasPhoto"
          :patientName="patient.name"
          compact
          titleClass="text-3xl font-bold text-indigo-950"
        >
          Dental Consultation
          <template #subtitle>
            <p class="mt-2 text-slate-600">{{ formatPatientNameWithId(patient.displayId, patient.name) }}</p>
          </template>
        </PatientPageHeading>

        <FormProvider v-bind="visitMethods">
          <div class="mb-6 rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
            <div
              v-if="visits && visits.length > 0"
              class="grid grid-cols-1 gap-4 md:grid-cols-2 md:items-center"
            >
              <div class="w-full max-w-md">
                <RHFDropdown
                  name="visitSelect"
                  label="Choose visit"
                  :dropdownOptions="
                    visits.map((visit) => ({
                      label: formatVisitDate(visit.date),
                      value: visit.id.toString(),
                    }))
                  "
                />
              </div>
              <div class="text-sm text-slate-600">
                Recording dental consultation for visit on
                <span class="font-semibold text-slate-900">{{ selectedVisit ? formatVisitDate(selectedVisit.date) : '-' }}</span>
              </div>
            </div>
            <div v-else class="rounded-lg border border-amber-200 bg-amber-50 p-4 text-amber-700">
              No visits found for this patient. Please create a visit first to
              record a dental consultation.
            </div>
          </div>
        </FormProvider>

        <DentalForm
          v-if="selectedVisit"
          :key="selectedVisit.id"
          :visitId="selectedVisit.id"
          :patientId="String(patientId)"
        />
      </div>
    </div>
  </PatientTopMenuLayout>
</template>
