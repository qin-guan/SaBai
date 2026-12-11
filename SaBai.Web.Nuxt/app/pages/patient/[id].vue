<script setup lang="ts">
import { PhArrowRight, PhClockCounterClockwise, PhDotsThreeVertical, PhProhibit, PhTrash } from '@phosphor-icons/vue'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Skeleton } from '@/components/ui/skeleton'

/**
 * The patient record: who they are, where today's visit is in the clinic
 * (vitals → vision → consult → dental → pharmacy, each step opens that
 * station), every past visit's journey, and their details — edited in place
 * like the station forms.
 *
 * Reading order: the banner (who), the current visit (the one place to act,
 * navy "primary" panel), then the chart for reference (grey panels) beside
 * the editable details.
 */
const patientId = useRouteId('id')
const { data: patient, isLoading, isError, error } = usePatient(patientId)
const { data: visitsData, isLoading: visitsLoading } = usePatientVisits(patientId)
const visits = computed(() => visitsData.value?.visits ?? [])
const current = computed(() => visits.value[0])
const next = computed(() => (current.value ? nextStep(current.value.journey) : null))
const progress = computed(() => (current.value ? requiredProgress(current.value.journey) : null))
/*
 * One solid main action per screen: while today's visit has a station to go
 * to, that is "Next: …"; otherwise (no visit, all done, or an old unfinished
 * one) it is starting a new visit.
 */
const nextIsMain = computed(() => !!next.value && !!current.value && isRecentVisit(current.value.date))
useRememberPatient(patientId)
const { isAdmin } = useCurrentUser()
const confirmingDelete = ref(false)
const confirmingAbandon = ref(false)
/** Only a visit that is still open can be abandoned (and a recent one is still in the queues). */
const canAbandon = computed(() => !!current.value && !current.value.journey.abandoned && !!next.value)

async function onDeleted() {
  confirmingDelete.value = false
  await navigateTo(paths.patient())
}

// No patient name in the title: titles are kept in the browser's history.
useHead({ title: "Patient · Sa'Bai" })
</script>

<template>
  <div class="flex flex-col gap-4">
    <div v-if="!patientId || isLoading" class="flex flex-col gap-2" role="status" aria-label="Loading patient">
      <Skeleton class="h-16 w-full" />
      <Skeleton class="h-48 w-full" />
    </div>
    <AppPanel v-else-if="!patient && isError" title="Couldn't load patient" tone="warning">
      <p>{{ describeLoadError(error, 'Couldn\'t load the patient.') }}</p>
    </AppPanel>
    <AppPanel v-else-if="!patient" title="Patient not found" tone="warning">
      <p>No patient with ID {{ patientId }}.</p>
    </AppPanel>
    <template v-else>
      <!-- The page title names the view; the banner right below names the patient. -->
      <PageHeader
        title="Patient record"
        :breadcrumbs="[{ label: 'Home', to: '/' }, { label: 'Patients', to: paths.patient() }, { label: formatPatientNameWithId(patient.name, patient.displayId) }]"
      />
      <PatientBanner :patient="patient">
        <template #actions>
          <StartVisitButton
            :patient-id="patient.id"
            :name="patient.name"
            :size="nextIsMain ? 'default' : 'lg'"
            :variant="nextIsMain ? 'outline' : 'success'"
          />
          <!-- Rare admin actions (the destructive one included) sit in a menu, away from the main action. -->
          <DropdownMenu v-if="isAdmin || canAbandon">
            <DropdownMenuTrigger as-child>
              <Button variant="ghost" size="icon" class="touch:size-11 max-sm:flex-none!" aria-label="More actions for this patient">
                <PhDotsThreeVertical weight="bold" aria-hidden="true" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" class="min-w-44">
              <DropdownMenuItem v-if="canAbandon" class="touch:min-h-11 touch:text-sm" @select="confirmingAbandon = true">
                <PhProhibit aria-hidden="true" /> Mark visit abandoned
              </DropdownMenuItem>
              <template v-if="isAdmin">
                <DropdownMenuItem as-child class="touch:min-h-11 touch:text-sm">
                  <NuxtLink :to="paths.settingsAuditLog({ entityType: 'Patient', entityId: patient.id })">
                    <PhClockCounterClockwise aria-hidden="true" /> Audit log
                  </NuxtLink>
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem variant="destructive" class="touch:min-h-11 touch:text-sm" @select="confirmingDelete = true">
                  <PhTrash aria-hidden="true" /> Delete patient
                </DropdownMenuItem>
              </template>
            </DropdownMenuContent>
          </DropdownMenu>
        </template>
      </PatientBanner>
      <AbandonVisitDialog
        v-if="confirmingAbandon && current"
        :visit-id="current.id"
        :patient-id="patient.id"
        :name="patient.name"
        @close="confirmingAbandon = false"
        @abandoned="confirmingAbandon = false"
      />
      <DeletePatientDialog
        v-if="confirmingDelete"
        :patient-id="patient.id"
        :name="patient.name"
        @close="confirmingDelete = false"
        @deleted="onDeleted"
      />

      <div class="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] xl:items-start">
        <div class="flex min-w-0 flex-col gap-4">
          <!-- The one place to act on this screen: always open, navy header. -->
          <AppPanel title="Current visit" tone="primary">
            <template #headerActions>
              <StatusBadge v-if="current?.journey.abandoned" tone="warning" icon>
                Abandoned
              </StatusBadge>
              <StatusBadge v-else-if="current && !next" tone="success" icon>
                Complete
              </StatusBadge>
            </template>

            <template #description>
              <span v-if="visitsLoading">Loading visits…</span>
              <span v-else-if="!current">No visits yet</span>
              <div v-else class="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                <span class="inline-flex items-center gap-1.5 font-semibold">
                  <span
                    class="size-2.5 shrink-0 outline outline-white/60"
                    :style="{ backgroundColor: current.villageColorHex }"
                    :title="`Village: ${current.villageName}`"
                    aria-hidden="true"
                  />
                  <span>{{ current.villageName }}</span>
                </span>
                <span aria-hidden="true">·</span>
                <span>{{ formatVisitDate(current.date) }}</span>
                <template v-if="progress">
                  <span aria-hidden="true">·</span>
                  <span>{{ progress.done }} of {{ progress.total }} done</span>
                </template>
              </div>
            </template>

            <StateMessage v-if="visitsLoading" kind="loading" message="Loading visits…" />
            <p v-else-if="!current" class="text-xs text-muted-foreground touch:text-sm">
              No visits yet. Start one with New visit above.
            </p>
            <div v-else class="flex flex-col gap-3">
              <!-- The record's main action: open the station the patient goes to next. -->
              <Button v-if="next" as-child :size="nextIsMain ? 'lg' : 'default'" :variant="nextIsMain ? 'default' : 'outline'" class="self-start max-sm:w-full">
                <NuxtLink :to="patientLinkFor(next.key, patient.id, current.id)">
                  Next: {{ next.label }} <PhArrowRight aria-hidden="true" />
                </NuxtLink>
              </Button>
              <JourneyTracker :journey="current.journey" :patient-id="patient.id" :visit-id="current.id" />
              <p v-if="current.journey.abandoned" class="text-xs text-muted-foreground touch:text-sm">
                This visit was abandoned and cannot be resumed. Start a new visit if the patient returns.
              </p>
              <p v-else class="text-xs text-muted-foreground touch:text-sm">
                Tap a station to open it for this visit.
              </p>
            </div>
          </AppPanel>

          <ChartSnapshot :patient-id="patient.id" />

          <VitalsFlowsheet :patient-id="patient.id" />

          <AppPanel
            title="Visit history"
            :description="visitsLoading ? undefined : `${visits.length} ${visits.length === 1 ? 'visit' : 'visits'}`"
            tone="reference"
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
