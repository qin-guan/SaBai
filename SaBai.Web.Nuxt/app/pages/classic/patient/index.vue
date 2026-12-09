<script setup lang="ts">
import { computed } from 'vue'
import { useQuery } from '@tanstack/vue-query'
import { saBaiAPIEndpointsPatientsListGetEndpointQueryOptions } from '#classic/sdk-hooks'
import PatientTopMenuLayout from '~/classic/components/layouts/PatientTopMenuLayout.vue'
import { apiConfig } from '~/classic/lib/api/config'
import PatientPhoto from '~/classic/components/PatientPhoto.vue'
import PatientCard from '~/classic/components/PatientCard.vue'
import PatientCardList from '~/classic/components/PatientCardList.vue'
import Breadcrumbs from '~/classic/components/Breadcrumbs.vue'
import LoadingSpinner from '~/classic/components/LoadingSpinner.vue'
import TableHeader from '~/classic/components/TableHeader.vue'
import TableRow from '~/classic/components/TableRow.vue'
import TableCell from '~/classic/components/TableCell.vue'
import { paths } from '~/classic/utils/paths'
import { IoEyeOutline } from '~/classic/icons'
import { formatPatientNameWithId } from '~/classic/lib/utils/patient'

definePageMeta({ layout: 'classic' })

// 1. Fetch data
// The layout's query (PatientsContext) keeps this list up to date; a failed
// background refresh keeps the rows already shown.
const { data, isLoading, isLoadingError: isError } = useQuery(
  saBaiAPIEndpointsPatientsListGetEndpointQueryOptions({}, apiConfig),
)
const patients = computed(() => data.value?.patients ?? [])

// Helper components & functions
const viewPatientLinkClass
  = 'inline-flex items-center justify-center gap-2 whitespace-normal rounded-lg bg-gray-600 px-2 py-2 text-center text-xs text-white transition hover:bg-gray-800 sm:px-3 sm:text-sm'

const badgeStyles = {
  blue: 'bg-blue-50 text-blue-700 border-blue-200',
  green: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  orange: 'bg-amber-50 text-amber-700 border-amber-200',
}

function patientBadges(patient: {
  hasPoorCard: boolean
  hasBS2Card: boolean
  hasSabaiCard: boolean
}) {
  return [
    { label: 'Poor', active: patient.hasPoorCard, color: 'orange' as const },
    { label: 'BS2', active: patient.hasBS2Card, color: 'blue' as const },
    { label: 'Sabai', active: patient.hasSabaiCard, color: 'green' as const },
  ].filter(badge => badge.active)
}

const badgeClass = (color: keyof typeof badgeStyles) =>
  `inline-flex items-center rounded-md px-2 py-1 text-xs font-medium ring-1 ring-inset ${badgeStyles[color]}`

function calculateAge(birthDate: Date) {
  const diff = Date.now() - birthDate.getTime()
  const ageDate = new Date(diff)
  return Math.abs(ageDate.getUTCFullYear() - 1970)
}
</script>

<template>
  <PatientTopMenuLayout>
    <div class="min-h-screen flex-1 p-8">
      <div class="w-full mx-auto">
        <Breadcrumbs
          :items="[{ label: 'Home', href: paths.home() }, { label: 'Patients' }]"
        />

        <!-- Header -->
        <div class="flex justify-between items-center mb-8">
          <div>
            <h1 class="text-3xl font-bold text-slate-900">Patients</h1>
            <p class="mt-2 text-slate-600">
              Manage patient records and medical information.
            </p>
          </div>
          <!-- Placeholder for future "Add Patient" button -->
        </div>
        <div class="bg-white rounded-xl shadow-sm border border-slate-200 overflow-hidden">
          <h1 v-if="isError" class="text-red-500">An error has occurred!</h1>

          <LoadingSpinner v-else-if="isLoading" message="Loading patients..." className="p-12" />

          <div v-else-if="patients.length === 0" class="p-12 text-center text-slate-500">
            No patients found. Seed the database or add a new record.
          </div>

          <template v-else>
            <!-- Mobile screens: stacked cards -->
            <PatientCardList>
              <PatientCard
                v-for="patient in patients"
                :key="patient.id"
                :patientId="patient.id"
                :hasPhoto="patient.hasPhoto"
                :name="formatPatientNameWithId(patient.displayId, patient.name)"
              >
                <template #patientCode>{{ patient.displayId || 'No ID' }}</template>
                <span class="text-sm text-slate-700 capitalize">{{ patient.gender }} • {{ calculateAge(new Date(patient.dateOfBirth)) }} yrs</span>
                <span class="text-xs text-slate-500">{{ patient.contactNo || '-' }}</span>
                <div class="flex gap-2">
                  <span
                    v-for="badge in patientBadges(patient)"
                    :key="badge.label"
                    :class="badgeClass(badge.color)"
                  >{{ badge.label }}</span>
                </div>
                <span v-if="patient.drugAllergy" class="text-sm text-slate-700">Allergies: {{ patient.drugAllergy }}</span>
                <NuxtLink :to="paths.patientDetail(patient.id)" :class="viewPatientLinkClass"><IoEyeOutline />View</NuxtLink>
              </PatientCard>
            </PatientCardList>

            <!-- Tablet and desktop screens: full table -->
            <div class="hidden overflow-x-auto md:block">
              <table class="min-w-full divide-y divide-slate-200">
                <TableHeader
                  :headers="[
                    'ID / Photo',
                    'Name',
                    'Basic Info',
                    'Status Flags',
                    'Allergies',
                    'Actions',
                  ]"
                />
                <tbody class="bg-white divide-y divide-slate-200">
                  <TableRow v-for="patient in patients" :key="patient.id">
                    <TableCell>
                      <div class="flex flex-col items-center gap-2">
                        <span class="text-sm font-medium text-slate-900">{{ patient.displayId || 'No ID' }}</span>
                        <PatientPhoto
                          :patientId="patient.id"
                          :hasPhoto="patient.hasPhoto"
                        />
                      </div>
                    </TableCell>
                    <TableCell>
                      <div class="flex flex-col">
                        <span class="text-sm font-medium text-slate-900">{{ formatPatientNameWithId(patient.displayId, patient.name) }}</span>
                      </div>
                    </TableCell>
                    <TableCell>
                      <div class="flex flex-col gap-1">
                        <span class="text-sm text-slate-700 capitalize">{{ patient.gender }} • {{ calculateAge(new Date(patient.dateOfBirth)) }} yrs</span>
                        <span class="text-xs text-slate-500">{{ patient.contactNo || '-' }}</span>
                      </div>
                    </TableCell>
                    <TableCell>
                      <div class="flex gap-2">
                        <span
                          v-for="badge in patientBadges(patient)"
                          :key="badge.label"
                          :class="badgeClass(badge.color)"
                        >{{ badge.label }}</span>
                      </div>
                    </TableCell>
                    <TableCell>
                      <div class="text-sm text-slate-700 max-w-xs truncate">{{ patient.drugAllergy }}</div>
                    </TableCell>
                    <TableCell>
                      <NuxtLink :to="paths.patientDetail(patient.id)" :class="viewPatientLinkClass"><IoEyeOutline />View</NuxtLink>
                    </TableCell>
                  </TableRow>
                </tbody>
              </table>
            </div>
          </template>
        </div>
      </div>
    </div>
  </PatientTopMenuLayout>
</template>
