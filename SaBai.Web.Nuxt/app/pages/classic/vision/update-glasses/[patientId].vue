<script setup lang="ts">
import { computed, onMounted, watch } from 'vue'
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
import EyesightForm from '~/classic/components/vision/EyesightForm.vue'
import type { EyesightFormValues } from '~/classic/types/eyesight'
import { formatVisitDate, latestVisit } from '~/classic/lib/utils/visit'
import { formatPatientNameWithId } from '~/classic/lib/utils/patient'
import PatientPageHeading from '~/classic/components/patient/PatientPageHeading.vue'

type UpdateGlassesFormValues = EyesightFormValues & { visitSelect: string }

definePageMeta({ layout: 'classic' })

const route = useRoute()
const patientId = computed(() => {
  const value = (route.params as Record<string, string | string[] | undefined>).patientId
  return Array.isArray(value) ? value[0] : value
})
// "onTouched": validate acuity/pinhole fields after first blur, then live on
// every change,intended behavior is that  errors surface before Save and clear once input is valid
const methods = useForm<UpdateGlassesFormValues>({ mode: 'onTouched' })
const { setValue } = methods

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

// Watch the form field to get selected visit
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
watch(visits, autoSelectVisit, { flush: 'post' })

// Only get selected visit when explicitly chosen from dropdown
const selectedVisit = computed(() =>
  selectedVisitValue.value
    ? visits.value?.find((v) => v.id.toString() === selectedVisitValue.value)
    : null,
)
</script>

<template>
  <PatientTopMenuLayout :getPatientLink="paths.visionUpdateGlasses">
    <LoadingSpinner
      v-if="patientLoading || visitsLoading"
      message="Loading patient and visits..."
      className="p-12"
    />
    <div v-else-if="!patient" class="p-8 text-center font-semibold text-red-500">Patient not found</div>
    <div v-else class="min-h-screen flex-1 p-8 bg-slate-50">
      <div class="w-full max-w-5xl">
        <Breadcrumbs
          :items="[
            { label: 'Home', href: paths.home() },
            { label: 'Vision', href: paths.vision() },
            {
              label: `Update Glasses — ${formatPatientNameWithId(patient.displayId, patient.name)}`,
            },
          ]"
        />

        <PatientPageHeading
          :patientId="patient.id"
          :hasPhoto="patient.hasPhoto"
          :patientName="patient.name"
        >
          Update Glasses — {{ formatPatientNameWithId(patient.displayId, patient.name) }}
        </PatientPageHeading>

        <div class="bg-white rounded-xl shadow-sm border border-slate-200 overflow-hidden">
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
                <div class="text-center text-sm text-slate-600">Filling up vision form for visit on
                  <span class="font-semibold text-slate-900">{{ selectedVisit ? formatVisitDate(selectedVisit.date) : '-' }}</span>
                </div>
              </div>
              <div
                v-else
                class="p-4 bg-amber-50 border border-amber-200 rounded-lg text-amber-700"
              >No visits found for this patient. Please create a visit first
                to update glasses prescription.</div>
            </div>

            <div class="p-6">
              <!--
                This "update glasses" flow edits the full eyesight record
                (acuity, pinhole, astigmatism, prescribed glasses, comments),
                so it uses the eyesight endpoints rather than the
                glasses-only endpoints.
              -->
              <EyesightForm
                v-if="selectedVisit"
                :key="selectedVisit.id"
                :visitId="selectedVisit.id"
                :visitSelect="selectedVisitValue ?? ''"
              />
              <div
                v-else-if="visits && visits.length > 0"
                class="text-center py-12 text-slate-400 font-medium border-2 border-dashed border-slate-200 rounded-xl"
              >Please choose a visit to view vision data.</div>
            </div>
          </FormProvider>
        </div>
      </div>
    </div>
  </PatientTopMenuLayout>
</template>
