<script setup lang="ts">
import { PhCaretRight, PhIdentificationCard, PhPencilSimple } from '@phosphor-icons/vue'
import type { SaBaiAPIEndpointsPatientsVisitsGetItem } from '@sabai/sdk/types'
import type { PatientDetail } from '~/composables/usePatientData'
import type { Crumb } from '~/components/app/PageHeader.vue'
import type { StationKey } from '~/utils/journey'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'

/**
 * Frame for a per-patient station screen: page header (the station's name as
 * the visible title), patient banner (with "Edit details" and a link to the
 * full record) with the visit selector attached under it, the visit's journey
 * (where the patient has been and goes next — each step opens that station on
 * the same visit), then the station form in the default slot (rendered only
 * once a visit is chosen). Regions are spaced by the root's `gap-4`, and the
 * slot's own top-level parts by its wrapper's, so forms need no outer margins.
 */
const props = defineProps<{
  station: StationKey
  title: string
  patient: PatientDetail | undefined
  visits: SaBaiAPIEndpointsPatientsVisitsGetItem[] | undefined
  selectedVisit: SaBaiAPIEndpointsPatientsVisitsGetItem | null
  isLoading: boolean
  summaryPrefix?: string
  emptyMessage: string
  chooseMessage: string
  allowEdit?: boolean
}>()
const visitId = defineModel<string>('visitId', { required: true })
const isEditing = ref(false)

const crumbs = computed<Crumb[]>(() => [
  { label: 'Home', to: '/' },
  { label: stationLabel(props.station), to: paths.patient(props.station) },
  { label: props.patient ? formatPatientNameWithId(props.patient.name, props.patient.displayId) : props.title },
])

/**
 * An abandoned visit is final: the server refuses new records on it. Pages wrap their form in
 * <VisitFormLock :locked="abandoned"> so nothing can be typed only to be lost when saving fails.
 */
const abandoned = computed(() => !!props.selectedVisit?.journey.abandoned)

const journeyId = useId()
const { open: journeyOpen, toggle: toggleJourney } = usePersistedToggle('station-journey', false)
/** The collapsed journey line: where to go next (the part to read), then progress. */
const journeySummary = computed(() => {
  const journey = props.selectedVisit?.journey
  if (!journey)
    return null
  if (abandoned.value)
    return { lead: 'Visit abandoned', rest: ' · it cannot be resumed' }
  const next = nextStep(journey)
  const { done, total } = requiredProgress(journey)
  return next
    ? { lead: `Next: ${next.label}`, rest: ` · ${done} of ${total} required done` }
    : { lead: 'All required stations done', rest: '' }
})

/** The chosen visit for the banner's pinned strip, numbered as in the visit picker. */
const visitLabel = computed(() => {
  const visit = props.selectedVisit
  const index = visit && props.visits ? props.visits.findIndex(v => v.id === visit.id) : -1
  return visit && props.visits && index >= 0 ? `Visit #${props.visits.length - index} · ${formatChartDate(visit.date)}` : undefined
})

// No patient name in the title: titles are kept in the browser's history.
useHead({ title: () => `${props.title} · Sa'Bai` })
</script>

<template>
  <div class="flex flex-col gap-4">
    <div v-if="props.isLoading" class="flex flex-col gap-2" role="status" aria-label="Loading patient and visits…">
      <Skeleton class="h-6 w-64" />
      <Skeleton class="h-16 w-full" />
      <Skeleton class="h-10 w-full" />
      <Skeleton class="h-64 w-full" />
    </div>
    <StateMessage v-else-if="!props.patient" kind="error" message="Patient not found." />
    <template v-else>
      <PageHeader :title="props.title" :breadcrumbs="crumbs" />
      <!-- Banner and visit strip touch (no gap): who, and which visit, read as one block. -->
      <div class="flex min-w-0 flex-col">
        <PatientBanner :patient="props.patient" :to="paths.patientDetail(props.patient.id)" :visit="visitLabel">
          <template #actions>
            <!-- Secondary: quiet, so the visit actions and the form's save stand out. -->
            <Button v-if="props.allowEdit" variant="ghost" @click="isEditing = true">
              <PhPencilSimple aria-hidden="true" /> Edit details
            </Button>
            <Button as-child variant="ghost">
              <NuxtLink :to="paths.patientDetail(props.patient.id)">
                <PhIdentificationCard aria-hidden="true" /> Patient record
              </NuxtLink>
            </Button>
            <StartVisitButton :patient-id="props.patient.id" :name="props.patient.name" variant="outline" />
          </template>
        </PatientBanner>
        <VisitSelector
          v-model="visitId"
          :visits="props.visits"
          :summary-prefix="props.summaryPrefix"
          :empty-message="props.emptyMessage"
        >
          <div v-if="props.selectedVisit" class="flex min-w-0 flex-col gap-2">
            <!-- Collapsed by default: one summary line; open for the clickable steps. -->
            <button
              type="button"
              class="flex min-w-0 cursor-pointer items-center gap-2 text-left text-xs hover:underline touch:min-h-11 touch:text-sm"
              :aria-expanded="journeyOpen"
              :aria-controls="journeyId"
              @click="toggleJourney"
            >
              <PhCaretRight weight="bold" class="size-3.5 shrink-0 transition-transform motion-reduce:transition-none" :class="journeyOpen && 'rotate-90'" aria-hidden="true" />
              <span class="text-muted-foreground">Journey</span>
              <span v-if="journeySummary" class="truncate">
                <span class="font-semibold text-foreground">{{ journeySummary.lead }}</span><span class="text-muted-foreground">{{ journeySummary.rest }}</span>
              </span>
            </button>
            <JourneyTracker
              v-show="journeyOpen"
              :id="journeyId"
              :journey="props.selectedVisit.journey"
              :patient-id="props.patient.id"
              :visit-id="props.selectedVisit.id"
              :active="props.station"
            />
          </div>
        </VisitSelector>
      </div>
      <!-- The station form: its top-level parts (flags, columns, save bar) are spaced like the page's regions. -->
      <div v-if="props.selectedVisit" class="flex min-w-0 flex-col gap-4">
        <!-- Said before the form: its fields are locked (see VisitFormLock), as saving would fail. -->
        <StateMessage
          v-if="abandoned"
          kind="warning"
          message="This visit was abandoned, so nothing more can be recorded on it. Start a new visit if the patient returns."
        />
        <slot :visit="props.selectedVisit" :patient="props.patient" :abandoned="abandoned" />
      </div>
      <div
        v-else-if="props.visits && props.visits.length > 0"
        class="border-2 border-dashed border-border py-12 text-center text-xs font-medium text-muted-foreground touch:text-sm"
      >
        {{ props.chooseMessage }}
      </div>
      <EditPatientDialog v-if="isEditing" :patient="props.patient" @close="isEditing = false" />
    </template>
  </div>
</template>
