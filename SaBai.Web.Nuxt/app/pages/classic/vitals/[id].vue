<script setup lang="ts">
import { computed, onMounted, watch as vueWatch } from 'vue'
import { useQuery } from '@tanstack/vue-query'
import {
  saBaiAPIEndpointsPatientsGetEndpointQueryOptions,
  saBaiAPIEndpointsPatientsVisitsGetEndpointQueryOptions,
} from '#classic/sdk-hooks'
import { FormProvider, useForm, useWatch, zodResolver } from '~/classic/lib/form'
import Breadcrumbs from '~/classic/components/Breadcrumbs.vue'
import { apiConfig } from '~/classic/lib/api/config'
import PatientTopMenuLayout from '~/classic/components/layouts/PatientTopMenuLayout.vue'
import LoadingSpinner from '~/classic/components/LoadingSpinner.vue'
import RHFDropdown from '~/classic/components/interactive/RHF/RHFDropdown.vue'
import { formatVisitDate, latestVisit } from '~/classic/lib/utils/visit'
import EditPatientDetailsButton from '~/classic/components/patient/EditPatientDetailsButton.vue'
import PatientPageHeading from '~/classic/components/patient/PatientPageHeading.vue'
import VitalsForm from '~/classic/components/vitals/VitalsForm.vue'
import {
  vitalsFormSchema,
  type VitalsFormInput,
  type VitalsFormOutput,
} from '~/classic/lib/validation/vitals'
import { formatPatientNameWithId } from '~/classic/lib/utils/patient'
import { paths } from '~/classic/utils/paths'
import { TextNodes } from '~/classic/components/scanFace/textNodes'

definePageMeta({ layout: 'classic' })

const route = useRoute()
const id = computed(() => (route.params as { id?: string | string[] }).id)
// Out-of-range values (e.g. ones that overflow a database column) are caught
// inline instead of failing on save.
const methods = useForm<VitalsFormInput, unknown, VitalsFormOutput>({
  resolver: zodResolver(vitalsFormSchema),
})
const { setValue } = methods

// Fetch patient
const { data: patient, isLoading: patientLoading } = useQuery(
  computed(() => ({
    ...saBaiAPIEndpointsPatientsGetEndpointQueryOptions(
      { path: { id: String(id.value) } },
      apiConfig,
    ),
    enabled: !!id.value,
  })),
)

// Fetch visits
const { data: visitsData, isLoading: visitsLoading } = useQuery(
  computed(() => ({
    ...saBaiAPIEndpointsPatientsVisitsGetEndpointQueryOptions(
      { path: { patientId: String(id.value) } },
      apiConfig,
    ),
    enabled: !!id.value,
  })),
)
const visits = computed(() => visitsData.value?.visits)

// Watch the form field to get selected visit (must be before early returns)
const selectedVisitValue = useWatch({
  control: methods.control,
  name: 'visitSelect',
})

// Default to the most recent visit.
const autoSelectVisit = () => {
  const latest = latestVisit(visits.value)
  if (latest && !methods.getValues('visitSelect')) {
    setValue('visitSelect', latest.id.toString())
  }
}
onMounted(autoSelectVisit)
vueWatch(visits, autoSelectVisit, { flush: 'post' })

// Only get selected visit when explicitly chosen from dropdown
const selectedVisit = computed(() =>
  selectedVisitValue.value
    ? visits.value?.find((v) => v.id.toString() === selectedVisitValue.value)
    : null,
)
</script>

<template>
  <PatientTopMenuLayout :get-patient-link="(patientId: string) => paths.vitalsDetail(patientId)">
    <!-- Ensure the router is fully initialized and patientId exists -->
    <LoadingSpinner
      v-if="patientLoading || visitsLoading"
      message="Loading patient and visits..."
      className="p-12"
    />

    <!-- Only check if patient is missing AFTER we are certain the query ran -->
    <div v-else-if="!patient" class="p-5 text-center font-semibold text-red-500">
      Patient not found
    </div>

    <div v-else class="min-h-screen flex-1 p-8 bg-slate-50">
      <div class="w-full max-w-5xl has-[[data-growth-chart]]:max-w-7xl">
        <Breadcrumbs
          :items="[
            { label: 'Home', href: paths.home() },
            { label: 'Vitals', href: paths.vitals() },
            {
              label: `Vitals for — ${formatPatientNameWithId(patient.displayId, patient.name)}`,
            },
          ]"
        />

        <PatientPageHeading
          :patientId="patient.id"
          :hasPhoto="patient.hasPhoto"
          :patientName="patient.name"
        >
          <TextNodes
            :parts="[
              'Patient Vitals —',
              ' ',
              formatPatientNameWithId(patient.displayId, patient.name),
            ]"
          />
          <template #actions>
            <EditPatientDetailsButton :patient="patient" />
          </template>
        </PatientPageHeading>

        <div class="bg-white rounded-xl shadow-sm border border-slate-200 overflow-clip">
          <FormProvider v-bind="methods">
            <div class="p-6 border-b border-slate-100 bg-slate-50/50">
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
                <div class="text-center text-sm text-slate-600">
                  Filling up vitals form for visit on
                  <span class="font-semibold text-slate-900">{{
                    selectedVisit ? formatVisitDate(selectedVisit.date) : '-'
                  }}</span>
                </div>
              </div>
              <div
                v-else
                class="p-4 bg-amber-50 border border-amber-200 rounded-lg text-amber-700"
              >
                No visits found for patient.
              </div>
            </div>

            <div class="bg-slate-50/50 p-6">
              <VitalsForm
                v-if="selectedVisit"
                :visitId="selectedVisit.id"
                :visitDate="selectedVisit.date"
                :patient="patient"
              />
              <div
                v-else-if="visits && visits.length > 0"
                class="text-center py-12 text-slate-400 font-medium border-2 border-dashed border-slate-200 rounded-xl"
              >
                Please choose a visit to view vitals.
              </div>
            </div>
          </FormProvider>
        </div>
      </div>
    </div>
  </PatientTopMenuLayout>
</template>
