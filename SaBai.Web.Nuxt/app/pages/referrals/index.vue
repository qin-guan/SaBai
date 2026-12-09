<script setup lang="ts">
import { PhBuildings, PhMagnifyingGlass, PhReceipt, PhX } from '@phosphor-icons/vue'
import type { SaBaiAPIDomainReferralStateKey } from '@sabai/sdk/types'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select'
import { collectUniqueTags, type TagMatchMode } from '@/utils/patient'
import {
  inReferralStatusGroup,
  isDentalReferral,
  matchesReferral,
  REFERRAL_PRIORITY_LABELS,
  referralPriorityTone,
  REFERRAL_STATE_OPTIONS,
  REFERRAL_STATUS_GROUPS,
  UNASSIGNED_PN_ON_RUN_KEY,
  UNSCHEDULED_RUN_KEY,
  type ReferralListItem,
  type ReferralStatusGroup,
} from '@/utils/referral'
import { formatBillAmount, hasReferralBill } from '@/utils/referralBills'
import { formatRunLabel, referralRunLabel, sortRuns } from '@/utils/referralRun'

/**
 * Referral worklist, laid out like the patient list: a status strip on top
 * (one cell per status, with counts) picks the list below, and each row is a
 * single link to the referral. Keyboard: ↓ from the search box enters the
 * list, ↑/↓ move between rows, Enter opens, and Esc on the referral comes back
 * to the same row with the filters kept.
 */
useHead({ title: "Referrals · Sa'Bai" })

const { data: referrals, isLoading, isError, error } = useReferralsList()
const { data: patientsData } = usePatientsList()
const { data: staff } = useStaffUsersList()
const { villageCodes } = useVillageCode()
const { data: runs } = useReferralRunsList()

// Kept for the session so coming back from a referral restores the view.
const filters = useState('referrals:filters', () => ({
  search: '',
  villageId: '',
  memberOnRunId: '',
  referralRunId: '',
  status: null as ReferralStatusGroup | null,
  tags: [] as string[],
  tagMatchMode: 'any' as TagMatchMode,
  statuses: [] as SaBaiAPIDomainReferralStateKey[],
}))
const lastOpened = useState<string | null>('referrals:last-opened', () => null)

// The referral list has no patient card numbers; the patient list does.
const patientsById = computed(() => new Map((patientsData.value?.patients ?? []).map(p => [p.id, p])))
const staffById = computed(() => new Map((staff.value ?? []).map(u => [u.id, u])))

function memberName(id: string | null | undefined): string | undefined {
  if (!id) return undefined
  const user = staffById.value.get(id)
  return user ? (user.nickname || user.userName) : undefined
}

const pnOnRunOptions = computed(() => {
  const assignedIds = new Set(
    (referrals.value ?? [])
      .map(r => r.memberOnRunId)
      .filter((id): id is string => !!id),
  )
  return (staff.value ?? [])
    .filter(u => u.roles.some(r => r.trim().toLowerCase() === 'pn') || assignedIds.has(u.id))
    .map(u => ({ value: u.id, label: u.nickname || u.userName }))
    .sort((a, b) => a.label.localeCompare(b.label))
})

/** Runs a referral is on (or that exist), for the run filter; in departure order. */
const runFilterOptions = computed(() => sortRuns(runs.value ?? []).map(run => ({ value: run.id, label: formatRunLabel(run) })))

const enrichedReferrals = computed<ReferralListItem[]>(() =>
  (referrals.value ?? []).map((item) => {
    const patient = patientsById.value.get(item.patientId)
    const tags = item.tags?.length ? item.tags : (patient?.tags ?? [])
    return { ...item, tags, patientDisplayId: patient?.displayId }
  }),
)

const availableReferralTags = computed(() =>
  collectUniqueTags(enrichedReferrals.value.map(r => r.tags)),
)

/** Referrals matching the search, village, PN on run, tags, and in-table status filters (before the status strip). */
const matching = computed(() => {
  const options = {
    search: filters.value.search,
    villageCodeId: filters.value.villageId || null,
    memberOnRunId: filters.value.memberOnRunId || null,
    referralRunId: filters.value.referralRunId || null,
    tags: filters.value.tags,
    tagMatchMode: filters.value.tagMatchMode,
    referralStates: filters.value.statuses,
  }
  return enrichedReferrals.value.filter(r => matchesReferral(r, options))
})
const rows = computed(() => matching.value.filter(r => inReferralStatusGroup(r.referralState, filters.value.status)))
// Rendered a page at a time; more are added as the list is scrolled.
const {
  visible: visibleRows,
  hasMore,
  showMore,
  showAll,
  reveal,
} = useIncrementalList(rows, { resetOn: filters, key: 'referrals' })

const statusCells = computed(() => {
  const count = (group: ReferralStatusGroup) => matching.value.filter(r => inReferralStatusGroup(r.referralState, group)).length
  const succeeded = matching.value.filter(r => r.referralState === 'CompletedSuccess').length
  const failed = matching.value.filter(r => r.referralState === 'CompletedFailure').length
  return [
    { key: null, label: 'All', count: matching.value.length, detail: `${matching.value.length - count('Completed')} not completed` },
    ...REFERRAL_STATUS_GROUPS.map(group => ({
      key: group.key,
      label: group.label,
      count: count(group.key),
      detail: group.key === 'Completed' && (succeeded || failed) ? `${succeeded} succeeded, ${failed} failed` : '',
    })),
  ]
})

const hasFilters = computed(
  () =>
    !!filters.value.search ||
    !!filters.value.villageId ||
    !!filters.value.memberOnRunId ||
    !!filters.value.referralRunId ||
    !!filters.value.status ||
    filters.value.tags.length > 0 ||
    filters.value.statuses.length > 0,
)
const listTitle = computed(() => {
  const group = REFERRAL_STATUS_GROUPS.find(g => g.key === filters.value.status)
  return group ? `${group.label} referrals` : 'All referrals'
})

function clearFilters() {
  filters.value = {
    search: '',
    villageId: '',
    memberOnRunId: '',
    referralRunId: '',
    status: null,
    tags: [],
    tagMatchMode: 'any',
    statuses: [],
  }
}

/** Esc in the search box clears it first; a second Esc leaves the field, a third goes back. */
function onSearchEsc(event: KeyboardEvent) {
  if (!filters.value.search)
    return
  event.stopPropagation()
  filters.value.search = ''
}

const list = ref<HTMLElement>()
const rowLinks = () => [...(list.value?.querySelectorAll<HTMLAnchorElement>('a.row-link') ?? [])]

/** ↓ from the search box goes to the first referral. */
function onSearchDown(event: KeyboardEvent) {
  const first = rowLinks()[0]
  if (!first)
    return
  event.preventDefault()
  first.focus()
}

/** ↑/↓ (and Home/End) move between rows; ↑ on the first row goes back to the search box. */
async function onListKeydown(event: KeyboardEvent) {
  const target = event.target as HTMLElement
  if (!target.classList.contains('row-link') || event.altKey || event.ctrlKey || event.metaKey)
    return
  let links = rowLinks()
  const index = links.indexOf(target as HTMLAnchorElement)
  let next: HTMLElement | undefined
  if (event.key === 'ArrowDown') {
    event.preventDefault()
    // Past the rendered rows: render the next page first.
    if (index === links.length - 1 && hasMore.value) {
      showMore()
      await nextTick()
      links = rowLinks()
    }
    next = links[index + 1]
  }
  else if (event.key === 'ArrowUp')
    next = index === 0 ? searchInput.value : links[index - 1]
  else if (event.key === 'Home')
    next = links[0]
  else if (event.key === 'End') {
    event.preventDefault()
    showAll()
    await nextTick()
    next = rowLinks().at(-1)
  }
  else
    return
  event.preventDefault()
  next?.focus()
  next?.scrollIntoView({ block: 'nearest' })
}

const searchInput = ref<HTMLInputElement>()
const searchWrap = ref<HTMLElement>()
onMounted(() => {
  searchInput.value = searchWrap.value?.querySelector('input') ?? undefined
})

// Back from a referral: put focus on its row so ↑/↓ carry on from there.
watch(rows, async () => {
  if (lastOpened.value == null)
    return
  // Its row may be past the rendered pages.
  const index = rows.value.findIndex(r => r.id === lastOpened.value)
  if (index >= 0)
    reveal(index)
  await nextTick()
  const link = list.value?.querySelector<HTMLAnchorElement>(`a.row-link[data-referral-id="${lastOpened.value}"]`)
  if (link) {
    link.focus({ preventScroll: true })
    link.scrollIntoView({ block: 'center' })
  }
  lastOpened.value = null
}, { immediate: true, flush: 'post' })

const shortDate = (date: string) => {
  const d = new Date(date)
  return d.toLocaleDateString(undefined, {
    day: 'numeric',
    month: 'short',
    year: d.getFullYear() === new Date().getFullYear() ? undefined : 'numeric',
  })
}

/** The run, the PN on it and the bill, folded into one quiet line under the referral. */
function logisticsLine(r: ReferralListItem): string {
  const run = referralRunLabel(r)
  return [
    run && `Scheduled: ${run}`,
    r.memberOnRunId && `Run: ${memberName(r.memberOnRunId) ?? 'PN assigned'}`,
    hasReferralBill(r) && `Paid: ${formatBillAmount(r.amountPaidUsd, r.amountPaidRiels)}`,
  ].filter(Boolean).join(' · ')
}

const gridCols = 'md:grid-cols-[2rem_minmax(9rem,1fr)_minmax(0,2fr)_5.5rem_11rem] lg:grid-cols-[2rem_minmax(9rem,1fr)_minmax(6rem,11rem)_minmax(0,2fr)_5.5rem_11rem]'
</script>

<template>
  <div class="flex flex-col gap-4">
    <PageHeader
      title="Referrals"
      description="Patients referred to partner clinics, from booth to outcome."
      :breadcrumbs="[{ label: 'Home', to: '/' }, { label: 'Referrals' }]"
      class="mb-0!"
    >
      <template #actions>
        <Button as-child variant="outline">
          <NuxtLink :to="paths.referralBills()">
            <PhReceipt aria-hidden="true" /> PN bills
          </NuxtLink>
        </Button>
        <Button as-child variant="outline">
          <NuxtLink :to="paths.settingsReferralPartners()">
            <PhBuildings aria-hidden="true" /> Partner clinics
          </NuxtLink>
        </Button>
      </template>
    </PageHeader>

    <!-- One cell per status: picks the list below and shows how many are in it (the same key-figure look as everywhere). -->
    <div role="group" aria-label="Filter by status" class="grid grid-cols-3 gap-px border border-border bg-border sm:grid-cols-6">
      <button
        v-for="cell in statusCells"
        :key="cell.key ?? 'all'"
        type="button"
        class="flex min-w-0 flex-col justify-start bg-card px-3 py-2 text-left hover:bg-accent focus-visible:bg-accent focus-visible:outline-none"
        :class="filters.status === cell.key && 'bg-accent shadow-[inset_0_-3px_0_var(--color-primary)]'"
        :aria-pressed="filters.status === cell.key"
        @click="filters.status = cell.key"
      >
        <StatTile :label="cell.label" :value="isLoading ? '–' : cell.count" :detail="cell.detail || undefined" :tone="!isLoading && cell.count === 0 ? 'muted' : 'default'" />
      </button>
    </div>

    <!-- One set of filters, on top of the list it filters (also on phones, where there are no column headings). -->
    <div>
      <FilterBar>
        <div ref="searchWrap" class="relative w-full sm:w-64">
          <PhMagnifyingGlass class="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
          <Input
            v-model="filters.search"
            type="search"
            placeholder="Name, ID, tag, reason or notes"
            class="bg-card pr-8 pl-8"
            aria-label="Search referrals"
            aria-keyshortcuts="ArrowDown"
            @keydown.esc="onSearchEsc"
            @keydown.down="onSearchDown"
          />
          <button
            v-if="filters.search"
            type="button"
            class="absolute top-1/2 right-1.5 -translate-y-1/2 p-1 text-muted-foreground hover:text-foreground"
            aria-label="Clear search"
            @click="filters.search = ''"
          >
            <PhX class="size-3.5" aria-hidden="true" />
          </button>
        </div>
        <NativeSelect v-model="filters.villageId" aria-label="Village" class="bg-card max-sm:w-full sm:w-40">
          <NativeSelectOption value="">
            All villages
          </NativeSelectOption>
          <NativeSelectOption v-for="v in villageCodes" :key="v.id" :value="v.id">
            {{ v.name }} ({{ v.code }})
          </NativeSelectOption>
        </NativeSelect>
        <NativeSelect v-model="filters.memberOnRunId" aria-label="PN on the run" class="bg-card max-sm:w-full sm:w-44">
          <NativeSelectOption value="">
            All PNs on runs
          </NativeSelectOption>
          <NativeSelectOption :value="UNASSIGNED_PN_ON_RUN_KEY">
            Unassigned
          </NativeSelectOption>
          <NativeSelectOption v-for="opt in pnOnRunOptions" :key="opt.value" :value="opt.value">
            {{ opt.label }}
          </NativeSelectOption>
        </NativeSelect>
        <NativeSelect v-model="filters.referralRunId" aria-label="Scheduled run" class="bg-card max-sm:w-full sm:w-52">
          <NativeSelectOption value="">
            All runs
          </NativeSelectOption>
          <NativeSelectOption :value="UNSCHEDULED_RUN_KEY">
            Not scheduled
          </NativeSelectOption>
          <NativeSelectOption v-for="opt in runFilterOptions" :key="opt.value" :value="opt.value">
            {{ opt.label }}
          </NativeSelectOption>
        </NativeSelect>
        <TagFilter
          v-model="filters.tags"
          v-model:match-mode="filters.tagMatchMode"
          :available-tags="availableReferralTags"
        />
        <StatusFilter
          v-model="filters.statuses"
          :options="REFERRAL_STATE_OPTIONS"
          label="Status"
        />
        <Button
          v-if="hasFilters"
          variant="ghost"
          size="sm"
          class="text-xs touch:h-10"
          @click="clearFilters"
        >
          Reset
        </Button>
        <template v-if="!isLoading" #count>
          <span role="status">{{ rows.length }} {{ rows.length === 1 ? 'referral' : 'referrals' }}</span>
        </template>
      </FilterBar>

      <section aria-labelledby="referrals-list-title" class="border border-border bg-card">
        <!-- The selected status cell above names the list on screen. -->
        <h2 id="referrals-list-title" class="sr-only">
          {{ listTitle }}
        </h2>
        <StateMessage v-if="isLoading" kind="loading" message="Loading referrals…" />
        <StateMessage v-else-if="isError && !referrals" kind="error" :message="describeLoadError(error, 'Couldn\'t load referrals. Check the connection and reload.')" />
        <div v-else-if="!enrichedReferrals.length" class="flex flex-col items-center gap-1 px-3 py-10 text-center" role="status">
          <p class="font-semibold">
            No referrals yet
          </p>
          <p class="text-xs text-muted-foreground touch:text-sm">
            Doctors and dentists add referrals from the consult form. They show up here for the PN team.
          </p>
        </div>
        <template v-else>
          <!-- Column headings (tablet and up). The tag and status filters are in the strip above, once. -->
          <div
            v-if="rows.length > 0"
            class="hidden items-center gap-x-3 border-b border-input bg-band px-3 py-1.5 text-xs font-semibold text-chrome md:grid"
            :class="gridCols"
          >
            <span />
            <span>Patient</span>
            <span class="hidden lg:block">Tags</span>
            <span>Referred for</span>
            <span>Referred</span>
            <span>Status</span>
          </div>

        <div v-if="!rows.length" class="flex flex-col items-center gap-2 px-3 py-10 text-center" role="status">
          <p class="text-xs text-muted-foreground touch:text-sm">
            No referrals match these filters.
          </p>
          <Button v-if="hasFilters" variant="outline" size="sm" @click="clearFilters">
            Clear filters
          </Button>
        </div>

        <ul
          v-else
          ref="list"
          class="divide-y divide-border"
          aria-keyshortcuts="ArrowDown ArrowUp Home End"
          @keydown="onListKeydown"
        >
          <li v-for="r in visibleRows" :key="r.id" class="even:bg-stripe">
            <!-- The whole row opens the referral (the name's link stretches over it); the tags and status sit above and act on their own. -->
            <div
              class="group relative grid grid-cols-[2.5rem_minmax(0,1fr)] items-start gap-x-3 gap-y-1.5 px-3 py-2 hover:bg-accent/60 has-[a.row-link:focus-visible]:bg-accent md:items-center md:py-1.5"
              :class="gridCols"
            >
              <span class="flex size-10 overflow-hidden md:size-8 [&>*]:size-full!">
                <PatientPhoto :patient-id="r.patientId" :has-photo="r.hasPhoto" :size="40" alt="" />
              </span>

              <div class="min-w-0">
                <NuxtLink
                  :to="paths.referralsDetail(r.id)"
                  :data-referral-id="r.id"
                  class="row-link block truncate text-sm font-bold text-chrome group-hover:text-primary group-hover:underline after:absolute after:inset-0 focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:-outline-offset-2 focus-visible:after:outline-ring touch:text-base"
                >
                  <span class="sr-only">Open referral for</span>
                  {{ r.patientName }}
                </NuxtLink>
                <p class="flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground touch:text-xs">
                  <PatientCode :village-code="r.villageCode" :village-color-hex="r.villageColorHex" :id="r.patientId" :display-id="r.patientDisplayId ?? r.villageCode" />
                  <span class="tabular-nums md:hidden">{{ shortDate(r.createdAt) }}</span>
                </p>
                <div v-if="r.tags?.length" class="mt-1 lg:hidden">
                  <PatientTagBadges
                    v-model:selected-tags="filters.tags"
                    :tags="r.tags"
                  />
                </div>
              </div>

              <span class="hidden min-w-0 lg:block">
                <PatientTagBadges
                  v-model:selected-tags="filters.tags"
                  :tags="r.tags"
                  show-empty
                />
              </span>

              <div class="col-start-2 min-w-0 text-xs touch:text-sm md:col-start-auto">
                <!-- Under the patient's name (the row's key), what they were referred for leads; the rest steps down to meta. -->
                <p class="flex flex-wrap items-center gap-x-1.5 gap-y-1 font-semibold text-foreground">
                  <StatusBadge v-if="isDentalReferral(r)" tone="info">
                    Dental
                  </StatusBadge>
                  <span>{{ r.referredFor }}</span>
                  <StatusBadge v-if="r.priority" :tone="referralPriorityTone(r.priority)">
                    {{ REFERRAL_PRIORITY_LABELS[r.priority] ?? r.priority }}
                  </StatusBadge>
                </p>
                <p v-if="r.recommendedFacility" class="mt-0.5 break-words text-foreground">
                  <span class="font-semibold text-muted-foreground">Facility:</span> {{ r.recommendedFacility }}
                </p>
                <p v-if="r.referralSummary" class="mt-0.5 line-clamp-2 break-words text-foreground">
                  {{ r.referralSummary }}
                </p>
                <p v-if="r.referralOutcome" class="truncate text-success">
                  <span class="font-semibold">Outcome:</span> {{ r.referralOutcome }}
                </p>
                <p v-else-if="r.referralNotes" class="line-clamp-2 text-muted-foreground md:line-clamp-1">
                  {{ r.referralNotes }}
                </p>
                <p v-if="logisticsLine(r)" class="mt-0.5 text-xs text-muted-foreground tabular-nums">
                  {{ logisticsLine(r) }}
                </p>
              </div>

              <span class="hidden text-xs text-muted-foreground tabular-nums md:block">{{ shortDate(r.createdAt) }}</span>

              <div class="relative z-[1] col-start-2 flex min-w-0 flex-col items-start gap-1 md:col-start-auto">
                <ReferralStateDropdown v-model="r.referralState" :referral-id="r.id" :patient-name="r.patientName" :label="`Status for ${r.patientName}`" class="w-full! min-w-0!" />
                <ReferralPdfLink :referral-id="r.id" :patient-name="r.patientName" variant="ghost" size="sm" label="PDF" />
              </div>
            </div>
          </li>
        </ul>
        <InfiniteListSentinel
          :has-more="hasMore"
          :shown="visibleRows.length"
          :total="rows.length"
          noun="referrals"
          @more="showMore()"
        />
        </template>
      </section>
    </div>
  </div>
</template>
