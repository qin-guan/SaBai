<script setup lang="ts">
import { computed } from 'vue'
import { useQuery } from '@tanstack/vue-query'
import { saBaiAPIEndpointsPatientsWithLatestVisitGetEndpointQueryOptions } from '#classic/sdk-hooks'
import PatientTopMenuLayout from '~/classic/components/layouts/PatientTopMenuLayout.vue'
import PatientPhoto from '~/classic/components/PatientPhoto.vue'
import Breadcrumbs from '~/classic/components/Breadcrumbs.vue'
import { apiConfig } from '~/classic/lib/api/config'
import { livePatientListOptions } from '~/classic/lib/context/PatientsContext'
import LoadingSpinner from '~/classic/components/LoadingSpinner.vue'
import TableHeader from '~/classic/components/TableHeader.vue'
import TableRow from '~/classic/components/TableRow.vue'
import TableCell from '~/classic/components/TableCell.vue'
import { paths } from '~/classic/utils/paths'
import Button from '~/classic/components/interactive/Button/Button.vue'
import { CiMedicalClipboard } from '~/classic/icons'
import PatientCode from '~/classic/components/PatientCode.vue'
import PatientCard from '~/classic/components/PatientCard.vue'
import PatientCardList from '~/classic/components/PatientCardList.vue'
import { formatPatientNameWithId } from '~/classic/lib/utils/patient'

definePageMeta({ layout: 'classic' })

const router = useRouter()

/**
 * Navigates to the vitals form page for a specific patient.
 * @param {number} id - The ID of the patient to update vitals for
 */
const handlePatientVitals = (id: string) => {
  router.push(paths.vitalsDetail(id))
}

// Fetch list of patients
// Kept up to date with other devices; a failed background refresh keeps the
// rows already shown (isLoadingError is only the first load failing).
const { data, isLoading, isLoadingError: isError } = useQuery({
  ...saBaiAPIEndpointsPatientsWithLatestVisitGetEndpointQueryOptions(apiConfig),
  ...livePatientListOptions,
})
const patients = computed(() => data.value?.patients)
</script>

<template>
  <PatientTopMenuLayout :get-patient-link="(id: string) => paths.vitalsDetail(id)">
    <div class="min-h-screen flex-1 p-8">
      <div class="w-full mx-auto">
        <Breadcrumbs :items="[{ label: 'Home', href: paths.home() }, { label: 'Vitals' }]" />
        <!-- Header for Vitals -->
        <div class="flex justify-between items-center mb-8">
          <div>
            <h1 class="text-3xl font-bold text-slate-900">Vitals</h1>
            <p class="mt-2 text-slate-600">Manage patient vital signs here.</p>
          </div>
        </div>
        <div class="bg-white rounded-xl shadow-sm border border-slate-200 overflow-hidden">
          <h1 v-if="isError" class="text-red-500">An error has occurred!</h1>

          <LoadingSpinner v-else-if="isLoading" message="Loading patients..." className="p-12" />

          <div v-else-if="!patients || patients.length === 0" class="p-12 text-center text-slate-500">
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
                <template #patientCode>
                  <PatientCode
                    :villageCode="patient.villageCode"
                    :villageColorHex="patient.villageColorHex"
                    :displayId="patient.displayId"
                  />
                </template>
                <Button :onClick="() => handlePatientVitals(patient.id)" title="Vitals" colour="emerald">
                  <template #icon><CiMedicalClipboard class="h-6 w-6" /></template>
                </Button>
              </PatientCard>
            </PatientCardList>

            <!-- Tablet and desktop screens: full table -->
            <div class="hidden overflow-x-auto md:block">
              <table class="min-w-full divide-y divide-slate-200">
                <TableHeader :headers="['ID', 'Photo', 'Name', 'Actions']" />
                <tbody class="bg-white divide-y divide-slate-200">
                  <TableRow v-for="patient in patients" :key="patient.id">
                    <TableCell>
                      <span class="text-sm font-medium text-slate-900">
                        <PatientCode
                          :villageCode="patient.villageCode"
                          :villageColorHex="patient.villageColorHex"
                          :displayId="patient.displayId"
                        />
                      </span>
                    </TableCell>
                    <TableCell>
                      <PatientPhoto :patientId="patient.id" :hasPhoto="patient.hasPhoto" />
                    </TableCell>
                    <TableCell>
                      <span class="text-sm font-medium text-slate-900">
                        {{ formatPatientNameWithId(patient.displayId, patient.name) }}
                      </span>
                    </TableCell>
                    <TableCell>
                      <Button :onClick="() => handlePatientVitals(patient.id)" title="Vitals" colour="emerald">
                        <template #icon><CiMedicalClipboard class="h-6 w-6" /></template>
                      </Button>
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
