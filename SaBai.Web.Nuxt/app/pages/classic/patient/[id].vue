<script setup lang="ts">
import { computed } from 'vue'
import { useQuery } from '@tanstack/vue-query'
import {
  saBaiAPIEndpointsPatientsGetEndpointQueryOptions,
  saBaiAPIEndpointsPatientsVisitsGetEndpointQueryOptions,
} from '#classic/sdk-hooks'
import PatientTopMenuLayout from '~/classic/components/layouts/PatientTopMenuLayout.vue'
import PatientPhoto from '~/classic/components/PatientPhoto.vue'
import PatientDetailSkeleton from '~/classic/components/PatientDetailSkeleton.vue'
import { calculateAge, formatPatientNameWithId } from '~/classic/lib/utils/patient'
import { apiConfig } from '~/classic/lib/api/config'
import Breadcrumbs from '~/classic/components/Breadcrumbs.vue'
import { paths } from '~/classic/utils/paths'
import EditPatientDetailsButton from '~/classic/components/patient/EditPatientDetailsButton.vue'

definePageMeta({ layout: 'classic' })

function parsePatientId(id: string | string[] | undefined) {
  return typeof id === 'string' && id.length > 0 ? id : null
}

const route = useRoute()
const patientId = computed(() =>
  parsePatientId((route.params as Record<string, string | string[] | undefined>).id),
)

const { data: patient, isLoading } = useQuery(
  computed(() => ({
    ...saBaiAPIEndpointsPatientsGetEndpointQueryOptions(
      { path: { id: patientId.value ?? '' } },
      apiConfig,
    ),
    enabled: !!patientId.value,
  })),
)

const { data: visitsData, isLoading: visitsLoading } = useQuery(
  computed(() => ({
    ...saBaiAPIEndpointsPatientsVisitsGetEndpointQueryOptions(
      { path: { patientId: patientId.value ?? '' } },
      apiConfig,
    ),
    enabled: !!patientId.value,
  })),
)
const visits = computed(() => visitsData.value?.visits ?? [])

const genderLabel = computed(() => (patient.value?.gender === 'male' ? 'Male' : 'Female'))
const ageYears = computed(() => (patient.value ? calculateAge(patient.value.dateOfBirth) : 0))

const details = computed(() => {
  const p = patient.value
  if (!p) return []
  return [
    { label: 'ID', value: p.displayId },
    { label: 'Name', value: p.name },
    {
      label: 'Identification Number',
      value: p.identificationNumber || '-',
    },
    { label: 'Contact Number', value: p.contactNo || '-' },
    {
      label: 'Gender',
      value: genderLabel.value,
    },
    {
      label: 'Date of Birth',
      value: new Date(p.dateOfBirth).toLocaleDateString(),
    },
    { label: 'Age', value: `${ageYears.value} years` },
    { label: 'Drug Allergy', value: p.drugAllergy },
    { label: 'POOR', value: p.hasPoorCard ? 'Yes' : 'No' },
    { label: 'BS2', value: p.hasBS2Card ? 'Yes' : 'No' },
    { label: 'Sabai Card', value: p.hasSabaiCard ? 'Yes' : 'No' },
  ]
})
</script>

<template>
  <PatientTopMenuLayout>
    <PatientDetailSkeleton v-if="!patientId || isLoading" />

    <div v-else-if="!patient" class="min-h-screen flex-1 p-8">
      <div class="w-full mx-auto">
        <Breadcrumbs
          :items="[
            { label: 'Home', href: paths.home() },
            { label: 'Patients', href: paths.patient() },
            { label: 'Not found' },
          ]"
        />
        <div class="bg-white rounded-xl shadow-sm border border-slate-200 p-6">
          <h1 class="text-2xl font-semibold text-slate-900 mb-2">
            Patient not found
          </h1>
          <p class="text-slate-600">No patient exists for ID: {{ patientId }}</p>
        </div>
      </div>
    </div>

    <div v-else class="min-h-screen flex-1 p-8">
      <div class="w-full mx-auto">
        <Breadcrumbs
          :items="[
            { label: 'Home', href: paths.home() },
            { label: 'Patients', href: paths.patient() },
            { label: formatPatientNameWithId(patient.displayId, patient.name) },
          ]"
        />
        <div class="bg-white rounded-xl shadow-sm border border-slate-200 p-6">
          <div class="flex items-center gap-4 mb-6">
            <PatientPhoto
              :patientId="patient.id"
              :hasPhoto="patient.hasPhoto"
              :height="64"
              :width="64"
              className="h-16 w-16 rounded-lg object-cover border border-slate-200"
            />
            <div class="flex-1">
              <h1 class="text-2xl font-semibold text-slate-900">{{ formatPatientNameWithId(patient.displayId, patient.name) }}</h1>
              <p class="text-slate-600">{{ ageYears }} yrs • {{ genderLabel }}</p>
            </div>
            <EditPatientDetailsButton :patient="patient" />
          </div>

          <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div
              v-for="detail in details"
              :key="detail.label"
              class="rounded-lg border border-slate-200 p-3"
            >
              <p class="text-xs font-medium text-slate-500 mb-1">{{ detail.label }}</p>
              <p class="text-sm text-slate-900 wrap-break-word">{{ detail.value }}</p>
            </div>
          </div>
        </div>

        <!-- Visits Section -->
        <div class="bg-white rounded-xl shadow-sm border border-slate-200 p-6 mt-2">
          <h2 class="text-xl font-semibold text-slate-900 mb-2">
            Visit History
          </h2>

          <div v-if="visitsLoading" class="text-center py-4">
            <p class="text-slate-500">Loading visits...</p>
          </div>
          <p v-else-if="!visits || visits.length === 0" class="text-slate-500 py-4">
            No visits recorded for this patient.
          </p>
          <div v-else class="space-y-3">
            <div
              v-for="(visit, index) in visits"
              :key="visit.id"
              class="flex items-center justify-between p-4 border border-slate-200 rounded-lg hover:bg-slate-50"
            >
              <div class="flex items-center gap-3">
                <div
                  class="w-3 h-3 rounded-full"
                  :style="{ backgroundColor: visit.villageColorHex }"
                  :title="`Village: ${visit.villageName}`"
                />
                <div>
                  <p class="font-medium text-slate-900">Visit #{{ visits.length - index }}</p>
                  <p class="text-sm text-slate-600">{{ visit.villageName }}</p>
                </div>
              </div>

              <div class="text-right">
                <p class="text-sm font-medium text-slate-900">{{ new Date(visit.date).toLocaleDateString() }}</p>
                <p class="text-xs text-slate-500">{{ new Date(visit.date).toLocaleTimeString() }}</p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  </PatientTopMenuLayout>
</template>
