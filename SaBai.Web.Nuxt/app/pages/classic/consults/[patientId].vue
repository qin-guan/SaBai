<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useQuery } from '@tanstack/vue-query'
import {
  saBaiAPIEndpointsPatientsGetEndpointQueryOptions,
  saBaiAPIEndpointsPatientsVisitsGetEndpointQueryOptions,
} from '#classic/sdk-hooks'
import { FormProvider, useForm, useWatch } from '~/classic/lib/form'
import PatientTopMenuLayout from '~/classic/components/layouts/PatientTopMenuLayout.vue'
import { paths } from '~/classic/utils/paths'
import Breadcrumbs from '~/classic/components/Breadcrumbs.vue'
import { TextNodes } from '~/classic/components/scanFace/textNodes'
import { apiConfig } from '~/classic/lib/api/config'
import LoadingSpinner from '~/classic/components/LoadingSpinner.vue'
import RHFDropdown from '~/classic/components/interactive/RHF/RHFDropdown.vue'
import { formatVisitDate, latestVisit } from '~/classic/lib/utils/visit'
import { calculateAge, formatPatientNameWithId } from '~/classic/lib/utils/patient'
import ConsultForm from '~/classic/components/consults/ConsultForm.vue'
import PreviousConsults from '~/classic/components/consults/PreviousConsults.vue'
import VisitSummaryPanel from '~/classic/components/consults/VisitSummaryPanel.vue'
import type { ConsultDto } from '~/classic/lib/mappers/consult.mapper'
import PatientDocuments from '~/classic/components/patient-documents/PatientDocuments.vue'
import PatientPageHeading from '~/classic/components/patient/PatientPageHeading.vue'

definePageMeta({ layout: 'classic' })

const route = useRoute()
const patientId = computed(() => route.params.patientId as string | undefined)

// A small form just for the visit selector so it can use `RHFDropdown`.
const visitForm = useForm<{ visitSelect: string }>({
  defaultValues: { visitSelect: '' },
})
const selectedVisitValue = useWatch({
  control: visitForm.control,
  name: 'visitSelect',
})
const selectedVisitId = computed(() => selectedVisitValue.value || null)

const editingState = ref<{
  visitId: string
  consult: ConsultDto
} | null>(null)
// Derived, so switching visit drops the edit without an effect.
const editingConsult = computed(() =>
  editingState.value?.visitId === selectedVisitId.value
    ? editingState.value.consult
    : null,
)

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

const selectedVisit = computed(() =>
  visits.value?.find((visit) => visit.id.toString() === selectedVisitId.value),
)

// Default to the most recent visit.
watch(
  visits,
  (list) => {
    const latest = latestVisit(list)
    if (latest && !visitForm.getValues('visitSelect')) {
      visitForm.setValue('visitSelect', latest.id.toString())
    }
  },
  { immediate: true, flush: 'post' },
)

const patientLabel = computed(() =>
  patient.value
    ? formatPatientNameWithId(patient.value.displayId, patient.value.name)
    : '',
)
</script>

<template>
  <PatientTopMenuLayout :get-patient-link="paths.consultsDetail">
    <LoadingSpinner
      v-if="patientLoading || visitsLoading"
      message="Loading patient and visits..."
      className="p-12"
    />

    <div v-else-if="!patient" class="p-8 text-center font-semibold text-red-500">
      Patient not found
    </div>

    <div v-else class="min-h-screen flex-1 bg-slate-50 p-8">
      <div class="w-full max-w-7xl">
        <Breadcrumbs
          :items="[
            { label: 'Home', href: paths.home() },
            { label: 'Consults', href: paths.consults() },
            { label: `Consult — ${patientLabel}` },
          ]"
        />

        <PatientPageHeading
          :patientId="patient.id"
          :hasPhoto="patient.hasPhoto"
          :patientName="patient.name"
        >
          <TextNodes :parts="['Consult —', ' ', patientLabel]" />
          <template #subtitle>
            <p class="mt-2 text-slate-600">
              {{ `${calculateAge(patient.dateOfBirth)} yrs • ${patient.gender === 'male' ? 'Male' : 'Female'}` }}
            </p>
          </template>
          <template #actions>
            <PatientDocuments :patientId="patient.id" />
          </template>
        </PatientPageHeading>

        <div class="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
          <div class="border-b border-slate-100 bg-slate-50/50 p-6">
            <div v-if="visits && visits.length > 0" class="w-full max-w-md">
              <FormProvider v-bind="visitForm">
                <RHFDropdown
                  name="visitSelect"
                  label="Choose visit"
                  placeholder="Select a visit"
                  :dropdownOptions="
                    visits.map((visit) => ({
                      label: formatVisitDate(new Date(visit.date)),
                      value: visit.id.toString(),
                    }))
                  "
                />
              </FormProvider>
            </div>
            <div
              v-else
              class="rounded-lg border border-amber-200 bg-amber-50 p-4 text-amber-700"
            >
              No visits found for this patient. Please create a visit first to
              record a consult.
            </div>
          </div>

          <div class="overflow-hidden">
            <div
              v-if="selectedVisitId"
              class="grid grid-cols-1 lg:h-[calc(100vh-280px)] lg:grid-cols-2"
            >
              <aside class="min-w-0 overflow-y-auto p-6 lg:border-r lg:border-slate-100">
                <VisitSummaryPanel
                  :visitId="selectedVisitId"
                  :visitDate="selectedVisit?.date"
                  :registrationRemarks="selectedVisit?.registrationRemarks"
                  :patient="{
                    dateOfBirth: patient.dateOfBirth,
                    gender: patient.gender,
                  }"
                />
                <PreviousConsults
                  :visitId="selectedVisitId"
                  :editingId="editingConsult?.id ?? null"
                  :onEdit="
                    (consult: ConsultDto) =>
                      (editingState = { visitId: selectedVisitId!, consult })
                  "
                />
              </aside>
              <div class="overflow-y-auto p-6">
                <ConsultForm
                  :key="`${selectedVisitId}-${editingConsult?.id ?? 'new'}`"
                  :visitId="selectedVisitId"
                  :drugAllergy="patient.drugAllergy"
                  :editingConsult="editingConsult"
                  :onCancelEdit="() => (editingState = null)"
                />
              </div>
            </div>
            <div
              v-else-if="visits && visits.length > 0"
              class="m-6 rounded-xl border-2 border-dashed border-slate-200 py-12 text-center font-medium text-slate-400"
            >
              Please choose a visit to record a consult.
            </div>
          </div>
        </div>
      </div>
    </div>
  </PatientTopMenuLayout>
</template>
