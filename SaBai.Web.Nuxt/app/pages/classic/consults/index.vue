<script setup lang="ts">
import { computed } from 'vue'
import { useQuery } from '@tanstack/vue-query'
import { saBaiAPIEndpointsPatientsWithLatestVisitGetEndpointQueryOptions } from '#classic/sdk-hooks'
import { paths } from '~/classic/utils/paths'
import { HiOutlinePencilSquare } from '~/classic/icons'
import PatientTopMenuLayout from '~/classic/components/layouts/PatientTopMenuLayout.vue'
import Breadcrumbs from '~/classic/components/Breadcrumbs.vue'
import PatientPhoto from '~/classic/components/PatientPhoto.vue'
import PatientCode from '~/classic/components/PatientCode.vue'
import PatientCard from '~/classic/components/PatientCard.vue'
import PatientCardList from '~/classic/components/PatientCardList.vue'
import LoadingSpinner from '~/classic/components/LoadingSpinner.vue'
import TableHeader from '~/classic/components/TableHeader.vue'
import TableRow from '~/classic/components/TableRow.vue'
import TableCell from '~/classic/components/TableCell.vue'
import { apiConfig } from '~/classic/lib/api/config'
import { livePatientListOptions } from '~/classic/lib/context/PatientsContext'
import { formatPatientNameWithId } from '~/classic/lib/utils/patient'

definePageMeta({ layout: 'classic' })

const router = useRouter()
// Kept up to date with other devices; a failed background refresh keeps the
// rows already shown (isLoadingError is only the first load failing).
const { data, isLoading, isLoadingError: isError } = useQuery({
  ...saBaiAPIEndpointsPatientsWithLatestVisitGetEndpointQueryOptions(apiConfig),
  ...livePatientListOptions,
})
const patients = computed(() => data.value?.patients)

const startConsult = (patientId: string) =>
  router.push(paths.consultsDetail(patientId))
</script>

<template>
  <PatientTopMenuLayout :get-patient-link="paths.consultsDetail">
    <div class="min-h-screen flex-1 p-8">
      <Breadcrumbs
        :items="[{ label: 'Home', href: paths.home() }, { label: 'Consults' }]"
      />
      <div class="mb-8">
        <h1 class="text-3xl font-bold text-slate-900">Consults</h1>
        <p class="mt-2 text-slate-600">
          Select a patient to record a consultation.
        </p>
      </div>
      <div class="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
        <h1 v-if="isError" class="text-red-500">An error has occurred!</h1>

        <LoadingSpinner v-else-if="isLoading" message="Loading patients..." className="p-12" />

        <div
          v-else-if="!patients || patients.length === 0"
          class="p-12 text-center text-slate-500"
        >
          No patients found. Add patients to record consults.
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
              <button
                type="button"
                title="Start Consult"
                class="inline-flex cursor-pointer items-center gap-2 whitespace-nowrap rounded-lg bg-emerald-600 px-3 py-2 text-sm text-white transition hover:bg-emerald-700"
                @click="startConsult(patient.id)"
              >
                <HiOutlinePencilSquare class="h-5 w-5" />
                Start Consult
              </button>
            </PatientCard>
          </PatientCardList>

          <!-- Tablet and desktop screens: full table -->
          <div class="hidden overflow-x-auto md:block">
            <table class="min-w-full divide-y divide-slate-200">
              <TableHeader :headers="['ID', 'Photo', 'Name', 'Actions']" />
              <tbody class="divide-y divide-slate-200 bg-white">
                <TableRow v-for="patient in patients" :key="patient.id">
                  <TableCell>
                    <PatientCode
                      :villageCode="patient.villageCode"
                      :villageColorHex="patient.villageColorHex"
                      :displayId="patient.displayId"
                      className="text-sm font-medium text-slate-900"
                    />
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
                    <button
                      type="button"
                      title="Start Consult"
                      class="inline-flex cursor-pointer items-center gap-2 whitespace-nowrap rounded-lg bg-emerald-600 px-3 py-2 text-sm text-white transition hover:bg-emerald-700"
                      @click="startConsult(patient.id)"
                    >
                      <HiOutlinePencilSquare class="h-5 w-5" />
                      Start Consult
                    </button>
                  </TableCell>
                </TableRow>
              </tbody>
            </table>
          </div>
        </template>
      </div>
    </div>
  </PatientTopMenuLayout>
</template>
