<script setup lang="ts">
import { PhArrowRight, PhClockCounterClockwise, PhTrash } from '@phosphor-icons/vue'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'

/**
 * The patient record: who they are, where today's visit is in the clinic
 * (vitals → vision → consult → dental → pharmacy, each step opens that
 * station), every past visit's journey, and their details — edited in place
 * like the station forms.
 */
const patientId = useRouteId('id')
const { data: patient, isLoading, isError, error } = usePatient(patientId)
const { data: visitsData, isLoading: visitsLoading } = usePatientVisits(patientId)
const visits = computed(() => visitsData.value?.visits ?? [])
const compact = useCompactScreen()
const current = computed(() => visits.value[0])
const next = computed(() => (current.value ? nextStep(current.value.journey) : null))
const progress = computed(() => (current.value ? requiredProgress(current.value.journey) : null))
useRememberPatient(patientId)
const { isAdmin } = useCurrentUser()
const confirmingDelete = ref(false)

async function onDeleted() {
  confirmingDelete.value = false
  await navigateTo(paths.patient())
}

// No patient name in the title: titles are kept in the browser's history.
useHead({ title: "Patient · Sa'Bai" })
</script>

<template>
  <div>
    <div v-if="!patientId || isLoading" class="flex flex-col gap-2" role="status" aria-label="Loading patient">
      <Skeleton class="h-16 w-full" />
      <Skeleton class="h-48 w-full" />
    </div>
    <AppPanel v-else-if="!patient && isError" title="Couldn't load patient">
      <p>{{ describeLoadError(error, 'Couldn\'t load the patient.') }}</p>
    </AppPanel>
    <AppPanel v-else-if="!patient" title="Patient not found">
      <p>No patient with ID {{ patientId }}.</p>
    </AppPanel>
    <template v-else>
      <PageHeader
        :title="formatPatientNameWithId(patient.name, patient.displayId)"
        :breadcrumbs="[{ label: 'Home', to: '/' }, { label: 'Patients', to: paths.patient() }, { label: formatPatientNameWithId(patient.name, patient.displayId) }]"
        hide-title
      />
      <PatientBanner :patient="patient">
        <template #actions>
          <Button v-if="isAdmin" as-child variant="ghost">
            <NuxtLink :to="paths.settingsAuditLog({ entityType: 'Patient', entityId: patient.id })">
              <PhClockCounterClockwise aria-hidden="true" /> Audit log
            </NuxtLink>
          </Button>
          <Button v-if="isAdmin" variant="ghost" class="text-destructive" @click="confirmingDelete = true">
            <PhTrash aria-hidden="true" /> Delete
          </Button>
          <StartVisitButton :patient-id="patient.id" :name="patient.name" size="lg" />
        </template>
      </PatientBanner>
      <DeletePatientDialog
        v-if="confirmingDelete"
        :patient-id="patient.id"
        :name="patient.name"
        @close="confirmingDelete = false"
        @deleted="onDeleted"
      />

      <div class="grid grid-cols-1 gap-3 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] xl:items-start">
        <div class="flex min-w-0 flex-col gap-3">
          <AppPanel
            title="Current visit"
            collapsible
            collapse-key="current-visit"
            :default-open="!visitsLoading && !current"
          >
            <template #headerActions>
              <!-- The record's main action: open the station the patient goes to next. -->
              <Button v-if="next && current" as-child size="sm">
                <NuxtLink :to="patientLinkFor(next.key, patient.id, current.id)">
                  Next: {{ next.label }} <PhArrowRight aria-hidden="true" />
                </NuxtLink>
              </Button>
              <Badge
                v-else-if="current"
                variant="outline"
                class="border-success/40 bg-success-subtle font-semibold text-success"
              >
                Complete
              </Badge>
            </template>

            <template #description>
              <span v-if="visitsLoading">Loading visits…</span>
              <span v-else-if="!current">No visits yet</span>
              <div v-else class="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                <span class="inline-flex items-center gap-1.5 font-medium text-foreground">
                  <span
                    class="size-2.5 shrink-0"
                    :style="{ backgroundColor: current.villageColorHex }"
                    :title="`Village: ${current.villageName}`"
                    aria-hidden="true"
                  />
                  <span>{{ current.villageName }}</span>
                </span>
                <span>·</span>
                <span>{{ formatVisitDate(current.date) }}</span>
                <template v-if="progress">
                  <span>·</span>
                  <span>{{ progress.done }} of {{ progress.total }} done</span>
                </template>
              </div>
            </template>

            <StateMessage v-if="visitsLoading" kind="loading" message="Loading visits…" />
            <p v-else-if="!current" class="text-xs text-muted-foreground touch:text-sm">
              No visits yet. Start one with New visit above.
            </p>
            <template v-else>
              <JourneyTracker :journey="current.journey" :patient-id="patient.id" :visit-id="current.id" />
              <p class="mt-2 text-xs text-muted-foreground touch:text-sm">
                Tap a station to open it for this visit.
              </p>
            </template>
          </AppPanel>

          <ChartSnapshot :patient-id="patient.id" />

          <VitalsFlowsheet :patient-id="patient.id" collapsible collapse-key="patient-vitals-flowsheet" :default-open="!compact" />

          <AppPanel
            title="Visit history"
            :description="visitsLoading ? undefined : `${visits.length} ${visits.length === 1 ? 'visit' : 'visits'}`"
            collapsible
            collapse-key="visit-history"
            flush
          >
            <StateMessage v-if="visitsLoading" kind="loading" message="Loading visits…" />
            <StateMessage v-else-if="visits.length === 0" message="No visits yet." />
            <ol v-else class="divide-y divide-border">
              <li v-for="(visit, index) in visits" :key="visit.id" class="flex flex-col gap-1.5 px-3 py-2">
                <div class="flex items-center justify-between gap-3">
                  <div class="flex items-center gap-2">
                    <span
                      class="size-3 shrink-0"
                      :style="{ backgroundColor: visit.villageColorHex }"
                      :title="`Village: ${visit.villageName}`"
                      aria-hidden="true"
                    />
                    <p class="font-semibold">
                      Visit #{{ visits.length - index }}
                      <span class="font-normal text-muted-foreground">· {{ visit.villageName }}</span>
                    </p>
                  </div>
                  <p class="text-right text-xs text-muted-foreground touch:text-sm">
                    {{ formatVisitDate(visit.date) }}
                  </p>
                </div>
                <JourneyTracker :journey="visit.journey" :patient-id="patient.id" :visit-id="visit.id" size="compact" />
              </li>
            </ol>
          </AppPanel>

          <PatientFilesPanel :patient-id="patient.id" />

          <PatientPrivacyPanel :patient-id="patient.id" />
        </div>

        <!-- Last in its column and on phones, so its save bar ends the page like the station forms. -->
        <PatientDetailsForm :key="patient.id" :patient="patient" class="min-w-0" />
      </div>
    </template>
  </div>
</template>
