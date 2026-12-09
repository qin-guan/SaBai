<script setup lang="ts">
import { PhCaretDown, PhCaretRight, PhScan } from '@phosphor-icons/vue'
import { useIntervalFn } from '@vueuse/core'
import type { PatientJourneyStatus, StationKey } from '~/utils/journey'
import type { TagMatchMode } from '~/utils/patient'
import type { StationThroughput } from '~/utils/waitTime'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'

/**
 * The patient list — one page for every station.
 *
 * Unfiltered it is the front desk's overview: every patient and where their
 * latest visit is in its journey (vitals → vision → consult → dental → pharmacy).
 * With `?station=vitals` (the sidebar's station links) it splits into two
 * sections: a "Waiting for <Station>" queue on top (earliest arrival first) and
 * a collapsible "Completed & other patients" section below. The queue holds
 * visits started in the last 12 hours, a window rolling from now rather than a
 * calendar day, so clinics running past midnight work without interruption and
 * patients who left before finishing an earlier clinic drop out of it
 * (see `isQueuedFor`).
 *
 * A station's list header shows how many still need it and roughly how long
 * someone sent there now would wait. The pace comes
 * from each station's measured throughput (records saved in the last hour, or
 * recent session), falling back to this device's form-fill times — see
 * utils/waitTime.ts and utils/serviceTime.ts.
 */
const route = useRoute()
const station = computed<StationKey | undefined>(() =>
  isStationKey(route.query.station) ? route.query.station : undefined,
)

useHead({ title: () => `${station.value ? stationLabel(station.value) : 'Patients'} · Sa'Bai` })

const { data, isLoading, isError: queryFailed, error } = usePatientsWithLatestVisit()
// Cached patients are still shown when a refresh fails (e.g. offline).
const isError = computed(() => queryFailed.value && !data.value)
type Row = NonNullable<typeof data.value>['patients'][number]

const allPatients = computed(() => data.value?.patients ?? [])

// The clock the 12-hour queue window and throughput run on, ticking each minute.
const now = shallowRef(new Date())
useIntervalFn(() => (now.value = new Date()), 60_000)

/** Whether a patient is in a station's queue now (latest visit started within 12 hours). */
const isQueued = (p: Row, s: StationKey) => isQueuedFor(p.lastVisitJourney, p.lastVisitDate, s, now.value)

const selectedTags = ref<string[]>([])
const tagMatchMode = ref<TagMatchMode>('any')
const selectedStatuses = ref<PatientJourneyStatus[]>([])

const availablePatientTags = computed(() =>
  collectUniqueTags(allPatients.value.map(p => p.tags)),
)

const hasActiveFilters = computed(() =>
  selectedTags.value.length > 0 || selectedStatuses.value.length > 0,
)

function clearFilters() {
  selectedTags.value = []
  selectedStatuses.value = []
}

const filteredPatients = computed(() =>
  allPatients.value.filter(
    p =>
      matchesTags(p.tags, selectedTags.value, tagMatchMode.value) &&
      matchesPatientStatus(p.lastVisitJourney, p.lastVisitDate, selectedStatuses.value, now.value),
  ),
)

/** How many patients each station still has to see. */
const waitingCounts = computed(() => {
  const counts = {} as Record<StationKey, number>
  for (const { key } of STATIONS)
    counts[key] = 0
  // One pass over the patients (thousands), not one per station.
  for (const p of allPatients.value) {
    if (!p.lastVisitJourney || !isRecentVisit(p.lastVisitDate, now.value))
      continue
    for (const { key } of STATIONS) {
      if (isWaitingFor(p.lastVisitJourney, key))
        counts[key]++
    }
  }
  return counts
})

// Throughput per station, refreshed each minute and whenever data changes.
const throughput = computed(() => {
  const journeys = allPatients.value.flatMap(p => (p.lastVisitJourney ? [p.lastVisitJourney] : []))
  const out = {} as Record<StationKey, StationThroughput>
  for (const { key } of STATIONS) {
    out[key] = withServiceTimeFallback(
      stationThroughput(journeys, key, now.value.getTime()),
      typicalServiceMinutes(key, now.value.getTime()).minutes,
    )
  }
  return out
})
/** Patients currently in the selected station's queue, earliest visit first. */
const waitingRows = computed(() => {
  const s = station.value
  if (!s)
    return []
  // Each date is parsed once, not on every comparison.
  return filteredPatients.value
    .filter(p => isQueued(p, s))
    .map(p => ({ p, at: new Date(p.lastVisitDate!).getTime() }))
    .sort((a, b) => a.at - b.at)
    .map(({ p }) => p)
})

const isDoneAtStation = (p: Row, s: StationKey) =>
  !!p.lastVisitJourney && stepState(p.lastVisitJourney, s).state === 'done'

/** Everyone not waiting for the selected station (completed this station first, then others). */
const otherSplit = computed(() => {
  const s = station.value
  const done: Row[] = []
  const rest: Row[] = []
  if (s) {
    for (const p of filteredPatients.value) {
      if (isQueued(p, s))
        continue
      ;(isDoneAtStation(p, s) ? done : rest).push(p)
    }
  }
  return { rows: [...done, ...rest], doneCount: done.length }
})
const otherRows = computed(() => otherSplit.value.rows)

/*
 * Thousands of rows with photos and journey tiles are slow to render, so each
 * section puts a page of rows in the DOM and adds more as it is scrolled
 * (counts, filters and wait times above still use every patient).
 */
const listResetOn = [station, selectedTags, tagMatchMode, selectedStatuses]
const primaryList = useIncrementalList(
  () => (station.value ? waitingRows.value : filteredPatients.value),
  { resetOn: listResetOn, key: 'patients:primary' },
)
const otherList = useIncrementalList(otherRows, { resetOn: listResetOn, key: 'patients:other' })

/*
 * A station's queue shows the next patient large ("Next up"), then the next
 * few in order; "Show all" opens the rest in place. Filters still apply to
 * the whole queue.
 */
const QUEUE_PREVIEW = 5
/** Minutes in clinic after which a wait is shown as long. */
const LONG_WAIT_MINUTES = 30
const showAllWaiting = ref(false)
watch(station, () => (showAllWaiting.value = false))

const sections = computed(() => {
  const s = station.value
  if (!s) {
    const countLabel = isLoading.value
      ? undefined
      : filteredPatients.value.length !== allPatients.value.length
        ? `${filteredPatients.value.length} of ${allPatients.value.length}`
        : `${allPatients.value.length}`

    return [
      {
        key: 'all',
        title: 'All patients',
        description: countLabel,
        collapsible: false,
        defaultOpen: true,
        arrivedLabel: 'Last visit',
        nextUp: undefined as Row | undefined,
        positionStart: 0,
        showWait: false,
        toggle: undefined as { label: string, expanded: boolean, run: () => void } | undefined,
        rows: primaryList.visible.value,
        total: primaryList.total.value,
        hasMore: primaryList.hasMore.value,
        showMore: primaryList.showMore,
        emptyMessage: hasActiveFilters.value
          ? 'No patients match the selected filters.'
          : 'No patients yet. Register one from Scan Face.',
        showScanFaceEmptyAction: !hasActiveFilters.value,
      },
    ]
  }

  const label = stationLabel(s)
  const waitingCount = waitingRows.value.length
  const minutes = stationWaitMinutes(throughput.value[s], waitingCounts.value[s])
  const waitingDescription = isLoading.value
    ? undefined
    : !waitingCount
        ? 'None waiting'
        : minutes !== null
          ? `${waitingCount} waiting · ${formatWait(minutes)} wait`
          : `${waitingCount} waiting`

  const doneCount = otherSplit.value.doneCount
  const otherDescription = doneCount > 0
    ? `${doneCount} done · ${otherRows.value.length} total`
    : `${otherRows.value.length}`

  const list = [
    {
      key: `waiting-${s}`,
      title: `Waiting for ${label}`,
      description: waitingDescription,
      collapsible: false,
      defaultOpen: true,
      arrivedLabel: 'Arrived',
      nextUp: waitingRows.value[0],
      positionStart: 2,
      showWait: true,
      rows: (showAllWaiting.value
        ? primaryList.visible.value.slice(1)
        : waitingRows.value.slice(1, QUEUE_PREVIEW)) as readonly Row[],
      total: primaryList.total.value,
      hasMore: showAllWaiting.value && primaryList.hasMore.value,
      showMore: primaryList.showMore,
      toggle: waitingCount > QUEUE_PREVIEW
        ? {
            label: showAllWaiting.value ? 'Show fewer' : `Show all ${waitingCount} waiting`,
            expanded: showAllWaiting.value,
            run: () => (showAllWaiting.value = !showAllWaiting.value),
          }
        : undefined,
      emptyMessage: hasActiveFilters.value
        ? `No patients waiting for ${label} match the selected filters.`
        : `Nobody is waiting for ${label}.`,
      showScanFaceEmptyAction: false,
    },
  ]

  if (!isLoading.value && !isError.value) {
    list.push({
      key: `other-${s}`,
      title: 'Completed & other patients',
      description: otherDescription,
      collapsible: true,
      defaultOpen: waitingCount === 0,
      arrivedLabel: 'Last visit',
      nextUp: undefined,
      positionStart: 0,
      showWait: false,
      toggle: undefined,
      rows: otherList.visible.value,
      total: otherList.total.value,
      hasMore: otherList.hasMore.value,
      showMore: otherList.showMore,
      emptyMessage: hasActiveFilters.value
        ? 'No other patients match the selected filters.'
        : 'No other patients.',
      showScanFaceEmptyAction: false,
    })
  }

  return list
})

/**
 * Where a row leads: in a station worklist, that station's form for the
 * patient's current visit; otherwise the patient record, which shows the
 * journey and the next step.
 */
const rowLink = (p: Row) =>
  station.value
    ? patientLinkFor(station.value, p.id, p.lastVisitId ?? undefined)
    : paths.patientDetail(p.id)

// Formatters are built once: toLocale*String builds a new one for every row.
const timeFormat = new Intl.DateTimeFormat(undefined, { hour: '2-digit', minute: '2-digit' })
const dayFormat = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short', year: '2-digit' })
const timeOf = (date: string) => timeFormat.format(new Date(date))
const dateOf = (date: string) => (isRecentVisit(date, now.value) ? timeOf(date) : dayFormat.format(new Date(date)))

/*
 * Rows show only what a station needs to pick the next patient: name, ID,
 * age/sex, allergy and the journey. Arrival time, time in clinic and tags
 * stay hidden until asked for with the "Show arrival time & tags" switch in
 * the list's "Filter & view" menu (remembered on this device), which reveals
 * them on every row as plain text. Rows carry no control of their own for it, so a row's only
 * targets are the row itself (opens the patient) and the journey steps; tags
 * are filtered from that menu, not from each row. The journey shows by
 * default; "Clinic journey" in the same menu hides it (also remembered),
 * for a station that only needs the names.
 */
const { open: showDetails, toggle: toggleDetails } = usePersistedToggle('patient-list-details', false)
const { open: showJourney, toggle: toggleJourney } = usePersistedToggle('patient-list-journey', true)

/** Time in clinic so far ("42 min", "1 h 05"), for visits within the last 12 hours. */
function minutesInClinic(date: string | null) {
  if (!isRecentVisit(date, now.value))
    return null
  return Math.max(0, Math.floor((now.value.getTime() - new Date(date!).getTime()) / 60_000))
}
const isLongWait = (date: string | null) => (minutesInClinic(date) ?? 0) >= LONG_WAIT_MINUTES
function waited(date: string | null) {
  const minutes = minutesInClinic(date)
  if (minutes === null)
    return ''
  return minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)} h ${String(minutes % 60).padStart(2, '0')}`
}

/*
 * One grid for the heading and every row, so columns line up:
 *   phone   photo | patient (meta below) | ›     journey on its own line
 *   tablet+ photo | patient (meta below) | journey | ›
 * With the journey hidden, its column (and line on phones) goes.
 */
const gridCols = computed(() => showJourney.value
  ? 'md:grid-cols-[2.5rem_minmax(0,1fr)_minmax(16rem,24rem)_auto]'
  : 'md:grid-cols-[2.5rem_minmax(0,1fr)_auto]')
</script>

<template>
  <div class="flex flex-col gap-3">
    <PageHeader
      :title="station ? stationLabel(station) : 'Patients'"
      :breadcrumbs="station
        ? [{ label: 'Home', to: '/' }, { label: 'Patients', to: paths.patient() }, { label: stationLabel(station) }]
        : [{ label: 'Home', to: '/' }, { label: 'Patients' }]"
      class="mb-0!"
    >
      <!-- Registration is the front desk's job: station worklists don't offer it. -->
      <template v-if="!station" #actions>
        <Button as-child size="lg">
          <NuxtLink :to="paths.scanFace()">
            <PhScan aria-hidden="true" /> Start visit / register
          </NuxtLink>
        </Button>
      </template>
    </PageHeader>

    <template v-for="(section, index) in sections" :key="section.key">
      <AppPanel
        :title="section.title"
        :description="section.description"
        :collapsible="section.collapsible"
        :default-open="section.defaultOpen"
        flush
      >
        <!--
          Filters and row options live behind one button in the list's own
          header (the first section's), so no toolbar sits above the list.
        -->
        <template v-if="index === 0" #actions>
          <PatientListOptions
            v-model:tags="selectedTags"
            v-model:match-mode="tagMatchMode"
            v-model:statuses="selectedStatuses"
            :available-tags="availablePatientTags"
            :show-details="showDetails"
            :show-journey="showJourney"
            @toggle-details="toggleDetails"
            @toggle-journey="toggleJourney"
          />
        </template>
        <StateMessage v-if="isError" kind="error" :message="describeLoadError(error, 'Couldn\'t load patients.')" />
        <StateMessage v-else-if="isLoading" kind="loading" message="Loading patients…" />
        <template v-else>
          <NextUpPatient
            v-if="section.nextUp && station"
            :patient="section.nextUp"
            :to="rowLink(section.nextUp)"
            :action-label="`Start ${stationLabel(station).toLowerCase()}`"
            :arrived="section.nextUp.lastVisitDate ? timeOf(section.nextUp.lastVisitDate) : undefined"
            :waited="waited(section.nextUp.lastVisitDate) || undefined"
            :long="isLongWait(section.nextUp.lastVisitDate)"
          />
          <!-- Column headings (tablet and up); filters are in the header menu. -->
          <div
            v-if="section.rows.length > 0"
            class="sticky top-[var(--app-header-h)] z-[2] hidden items-center gap-x-3 border-b border-input bg-band px-3 py-1.5 text-xs font-semibold text-chrome md:grid"
            :class="gridCols"
          >
            <span />
            <span>Patient</span>
            <span v-if="showJourney">Journey</span>
            <span />
          </div>

          <div v-if="section.rows.length === 0 && !section.nextUp" class="flex flex-col items-center gap-2 px-3 py-10 text-center">
            <p class="text-xs text-muted-foreground touch:text-sm" role="status">
              {{ section.emptyMessage }}
            </p>
            <div v-if="hasActiveFilters" class="flex flex-wrap justify-center gap-2">
              <Button size="sm" variant="outline" @click="clearFilters">
                Clear filters
              </Button>
            </div>
            <div v-else-if="section.showScanFaceEmptyAction" class="flex flex-wrap justify-center gap-2">
              <Button as-child size="sm" variant="outline">
                <NuxtLink :to="paths.scanFace()">
                  <PhScan aria-hidden="true" /> Open Scan Face
                </NuxtLink>
              </Button>
            </div>
          </div>

          <ul v-else-if="section.rows.length > 0" class="divide-y divide-border">
            <li v-for="(patient, rowIndex) in section.rows" :key="patient.id">
              <!--
                The whole row opens the patient (the name's link stretches over
                it); only the journey steps sit above that (z-[1]).
              -->
              <div
                class="group relative grid grid-cols-[2.5rem_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2 px-3 py-2.5 hover:bg-accent/60 has-[a.row-link:focus-visible]:bg-accent"
                :class="gridCols"
              >
                <span class="flex size-10 overflow-hidden [&>*]:size-full!">
                  <PatientPhoto :patient-id="patient.id" :has-photo="patient.hasPhoto" :size="40" alt="" />
                </span>

                <div class="min-w-0">
                  <p class="flex min-w-0 items-center gap-2">
                    <span
                      v-if="section.positionStart"
                      class="inline-flex size-6 shrink-0 items-center justify-center rounded-full bg-muted text-xs font-bold text-muted-foreground tabular-nums"
                      :aria-label="`Number ${section.positionStart + rowIndex} in the queue`"
                    >{{ section.positionStart + rowIndex }}</span>
                    <NuxtLink
                      :to="rowLink(patient)"
                      class="row-link min-w-0 shrink truncate text-lg font-semibold group-hover:text-primary after:absolute after:inset-0 focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:-outline-offset-2 focus-visible:after:outline-ring"
                    >
                      <span class="sr-only">{{ station ? `Open ${stationLabel(station)}:` : 'Open record:' }}</span>
                      {{ patient.name }}
                    </NuxtLink>
                    <AllergyFlag :allergy="patient.drugAllergy" class="max-w-[50%] shrink-0" />
                  </p>
                  <p class="flex flex-wrap items-center gap-x-2 text-sm text-muted-foreground">
                    <PatientCode class="font-semibold text-foreground" :village-code="patient.villageCode" :village-color-hex="patient.villageColorHex" :id="patient.id" :display-id="patient.displayId" />
                    <span>{{ calculateAge(patient.dateOfBirth) }} y <span class="capitalize">{{ patient.gender }}</span></span>
                    <span
                      v-if="section.showWait && !showDetails && waited(patient.lastVisitDate)"
                      class="tabular-nums font-semibold"
                      :class="isLongWait(patient.lastVisitDate) ? 'text-warning' : 'text-foreground'"
                    >Waiting {{ waited(patient.lastVisitDate) }}</span>
                    <span v-if="showDetails && patient.lastVisitDate" class="tabular-nums">
                      {{ section.arrivedLabel }} <span class="text-foreground">{{ dateOf(patient.lastVisitDate) }}</span><template v-if="waited(patient.lastVisitDate)">
                        · in clinic <span class="text-foreground">{{ waited(patient.lastVisitDate) }}</span>
                      </template>
                    </span>
                  </p>
                  <p v-if="showDetails && patient.tags?.length" class="mt-1 flex flex-wrap items-center gap-1">
                    <span class="sr-only">Tags:</span>
                    <Badge v-for="tag in patient.tags" :key="tag" variant="secondary" class="max-w-full min-w-0">
                      <span class="truncate">{{ tag }}</span>
                    </Badge>
                  </p>
                </div>

                <div v-if="showJourney" class="relative z-[1] col-span-3 min-w-0 md:col-span-1 md:col-start-3 md:row-start-1">
                  <JourneyTracker
                    v-if="patient.lastVisitJourney && patient.lastVisitId"
                    :journey="patient.lastVisitJourney"
                    :patient-id="patient.id"
                    :visit-id="patient.lastVisitId"
                    :active="station"
                    size="compact"
                  />
                  <span v-else class="text-xs text-muted-foreground">No visit yet</span>
                </div>

                <PhCaretRight class="col-start-3 row-start-1 size-5 text-muted-foreground group-hover:text-primary" :class="showJourney && 'md:col-start-4'" aria-hidden="true" />
              </div>
            </li>
          </ul>
          <InfiniteListSentinel
            :has-more="section.hasMore"
            :shown="section.rows.length + (section.nextUp ? 1 : 0)"
            :total="section.total"
            noun="patients"
            @more="section.showMore()"
          />
          <div v-if="section.toggle" class="border-t border-border">
            <button
              type="button"
              class="flex min-h-11 w-full items-center justify-center gap-1.5 px-3 py-2 text-sm font-semibold text-primary hover:bg-accent/60 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring"
              :aria-expanded="section.toggle.expanded"
              @click="section.toggle.run()"
            >
              {{ section.toggle.label }}
              <PhCaretDown class="size-4 transition-transform motion-reduce:transition-none" :class="section.toggle.expanded && 'rotate-180'" aria-hidden="true" />
            </button>
          </div>
        </template>
      </AppPanel>
      <!-- Under the waiting list: the next patient comes first, going back to one already seen second. -->
      <DoneConsults v-if="index === 0 && station === 'consults'" />
    </template>
  </div>
</template>
