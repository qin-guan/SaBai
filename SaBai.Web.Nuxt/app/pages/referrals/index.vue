<script setup lang="ts">
import { PhBuildings, PhCaretLeft, PhCaretRight, PhFunnel, PhMagnifyingGlass, PhReceipt, PhX } from '@phosphor-icons/vue'
import { useMediaQuery, useSwipe } from '@vueuse/core'
import type { SaBaiAPIDomainReferralStateKey } from '@sabai/sdk/types'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select'
import { collectUniqueTags, type TagMatchMode } from '@/utils/patient'
import {
  matchesReferral,
  REFERRAL_PIPELINE_GROUPS,
  REFERRAL_STATE_OPTIONS,
  REFERRAL_STATUS_GROUPS,
  referralStatusGroupOf,
  sortReferralsByPriority,
  UNASSIGNED_PN_ON_RUN_KEY,
  UNSCHEDULED_RUN_KEY,
  type ReferralListItem,
  type ReferralStatusGroup,
} from '@/utils/referral'
import { formatRunLabel, sortRuns } from '@/utils/referralRun'

/**
 * Referral board: one lane per status, in the order a referral moves through
 * them (New → Seen → Outgoing → Completed), with each patient as a card;
 * urgent referrals lead each lane, then early ones.
 * Changing a card's status moves it to its new lane. Referrals marked None sit
 * outside the flow, in a panel under the board.
 *
 * Wide screens show the four lanes side by side. Phones and tablets show one
 * lane at a time: the step bar on top picks it, and swiping the lane left or
 * right moves to the next or previous step.
 *
 * Keyboard: ↓ from the search box enters the board, ↑/↓ move between cards in
 * a lane, ←/→ move to the next lane, Enter opens, and Esc on the referral
 * comes back to the same card with the filters kept.
 */
useHead({ title: "Referrals · Sa'Bai" })

const { data: referrals, isLoading, isError, error } = useReferralsList()
const { data: patientsData } = usePatientsList()
const { data: staff } = useStaffUsersList()
const { villageCodes } = useVillageCode()
const { data: runs } = useReferralRunsList()

// Kept for the session so coming back from a referral restores the view.
const filters = useState('referrals:board-filters', () => ({
  search: '',
  villageId: '',
  memberOnRunId: '',
  referralRunId: '',
  tags: [] as string[],
  tagMatchMode: 'any' as TagMatchMode,
  statuses: [] as SaBaiAPIDomainReferralStateKey[],
}))
/** The lane shown on narrow screens. */
const activeLane = useState<ReferralStatusGroup>('referrals:lane', () => 'New')
const lastOpened = useState<string | null>('referrals:last-opened', () => null)
/** Whether the None panel under the board is open. */
const noneOpen = ref(false)

/** Four lanes fit side by side from here; below it the board shows one lane at a time. */
const isWide = useMediaQuery('(min-width: 1024px)')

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

/** Referrals matching the search and filters, across every lane. */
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

/** The matching referrals in each lane: urgent first, then early, then the rest in list order. */
const byLane = computed(() => {
  const lanes = Object.fromEntries(REFERRAL_STATUS_GROUPS.map(g => [g.key, [] as ReferralListItem[]])) as Record<ReferralStatusGroup, ReferralListItem[]>
  for (const r of matching.value)
    lanes[referralStatusGroupOf(r.referralState)].push(r)
  for (const key of Object.keys(lanes) as ReferralStatusGroup[])
    lanes[key] = sortReferralsByPriority(lanes[key])
  return lanes
})

// Each lane is rendered a page at a time; more cards are added as it is scrolled.
const laneLists = Object.fromEntries(REFERRAL_STATUS_GROUPS.map(g => [
  g.key,
  useIncrementalList(() => byLane.value[g.key], { resetOn: filters, key: `referrals:${g.key}`, pageSize: 30 }),
])) as Record<ReferralStatusGroup, ReturnType<typeof useIncrementalList<ReferralListItem>>>

function laneDetail(key: ReferralStatusGroup): string {
  if (key !== 'Completed')
    return ''
  const items = byLane.value.Completed
  const succeeded = items.filter(r => r.referralState === 'CompletedSuccess').length
  const failed = items.filter(r => r.referralState === 'CompletedFailure').length
  return succeeded || failed ? `${succeeded} succeeded, ${failed} failed` : ''
}

const lanes = computed(() => REFERRAL_STATUS_GROUPS.map(g => ({
  key: g.key,
  label: g.label,
  count: byLane.value[g.key].length,
  detail: laneDetail(g.key),
  visible: laneLists[g.key].visible.value,
  hasMore: laneLists[g.key].hasMore.value,
})))
const pipelineLanes = computed(() => lanes.value.filter(l => l.key !== 'None'))
const noneLane = computed(() => lanes.value.find(l => l.key === 'None')!)
/** Lanes on screen: all four when wide, else the one picked in the step bar. */
const shownLanes = computed(() => (isWide.value ? pipelineLanes.value : pipelineLanes.value.filter(l => l.key === activeLane.value)))

// An older session may have left the lane on None (now under the board).
if (!REFERRAL_PIPELINE_GROUPS.some(g => g.key === activeLane.value))
  activeLane.value = 'New'

const activeIndex = computed(() => REFERRAL_PIPELINE_GROUPS.findIndex(g => g.key === activeLane.value))
const previousLane = computed(() => pipelineLanes.value[activeIndex.value - 1])
const nextLane = computed(() => pipelineLanes.value[activeIndex.value + 1])

const board = ref<HTMLElement>()
const stepBar = ref<HTMLElement>()

/** Shows another lane on a narrow screen, keeping the step bar in view. */
function showLane(key: ReferralStatusGroup) {
  if (key === activeLane.value)
    return
  activeLane.value = key
  const top = stepBar.value?.getBoundingClientRect().top
  const headerHeight = Number.parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--app-header-h')) || 48
  // Scrolled past the top of the lane: go back to its first card.
  if (top != null && top <= headerHeight + 1)
    board.value?.scrollIntoView({ block: 'start' })
}

const swipeStart = shallowRef<{ x: number, y: number } | null>(null)
// Swiping the lane sideways moves along the steps (narrow screens only).
useSwipe(board, {
  threshold: 60,
  onSwipeEnd(event, direction) {
    if (isWide.value || (direction !== 'left' && direction !== 'right'))
      return
    const touch = event.changedTouches[0]
    const start = swipeStart.value
    // Mostly sideways, so a scroll down the lane never changes it.
    if (!touch || !start || Math.abs(touch.clientX - start.x) < 2 * Math.abs(touch.clientY - start.y))
      return
    const target = direction === 'left' ? nextLane.value : previousLane.value
    if (target)
      showLane(target.key)
  },
  onSwipeStart(event) {
    const touch = event.touches[0]
    swipeStart.value = touch ? { x: touch.clientX, y: touch.clientY } : null
  },
})

const activeFilterCount = computed(() =>
  [filters.value.villageId, filters.value.memberOnRunId, filters.value.referralRunId].filter(Boolean).length
  + (filters.value.tags.length > 0 ? 1 : 0)
  + (filters.value.statuses.length > 0 ? 1 : 0),
)
const hasFilters = computed(() => !!filters.value.search || activeFilterCount.value > 0)
/** The filters beyond the search box fold away on phones. */
const showFilters = ref(activeFilterCount.value > 0)

function clearFilters() {
  filters.value = {
    search: '',
    villageId: '',
    memberOnRunId: '',
    referralRunId: '',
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

const laneEls = () => [...(board.value?.querySelectorAll<HTMLElement>('[data-lane]') ?? [])]
const cardLinks = (lane: Element | undefined) => [...(lane?.querySelectorAll<HTMLAnchorElement>('a.card-link') ?? [])]

/** ↓ from the search box goes to the first card on the board. */
function onSearchDown(event: KeyboardEvent) {
  const first = laneEls().map(l => cardLinks(l)[0]).find(Boolean)
  if (!first)
    return
  event.preventDefault()
  first.focus()
}

/** ↑/↓ (and Home/End) move within a lane; ←/→ move to the next lane with cards. */
async function onBoardKeydown(event: KeyboardEvent) {
  const target = event.target as HTMLElement
  if (!target.classList.contains('card-link') || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey)
    return
  const laneEl = target.closest<HTMLElement>('[data-lane]')
  if (!laneEl)
    return
  const laneKey = laneEl.dataset.lane as ReferralStatusGroup
  const list = laneLists[laneKey]
  let links = cardLinks(laneEl)
  const index = links.indexOf(target as HTMLAnchorElement)
  let next: HTMLElement | undefined

  if (event.key === 'ArrowDown') {
    event.preventDefault()
    // Past the rendered cards: render the next page first.
    if (index === links.length - 1 && list.hasMore.value) {
      list.showMore()
      await nextTick()
      links = cardLinks(laneEl)
    }
    next = links[index + 1]
  }
  else if (event.key === 'ArrowUp')
    next = index === 0 ? searchInput.value : links[index - 1]
  else if (event.key === 'Home')
    next = links[0]
  else if (event.key === 'End') {
    event.preventDefault()
    list.showAll()
    await nextTick()
    next = cardLinks(laneEl).at(-1)
  }
  else if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
    event.preventDefault()
    const step = event.key === 'ArrowRight' ? 1 : -1
    if (isWide.value) {
      // The nearest lane that way with cards, at the same height where it can.
      const all = laneEls()
      for (let i = all.indexOf(laneEl) + step; i >= 0 && i < all.length; i += step) {
        const other = cardLinks(all[i])
        if (other.length) {
          next = other[Math.min(index, other.length - 1)]
          break
        }
      }
    }
    else {
      const target = step > 0 ? nextLane.value : previousLane.value
      if (target) {
        showLane(target.key)
        await nextTick()
        next = cardLinks(laneEls()[0])[0] ?? stepBar.value?.querySelector<HTMLElement>('[aria-selected="true"]') ?? undefined
      }
    }
  }
  else
    return
  event.preventDefault()
  next?.focus()
  next?.scrollIntoView({ block: 'nearest' })
}

/** ←/→ in the step bar move between steps (tabs pattern). */
function onStepKeydown(event: KeyboardEvent) {
  const step = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0
  const target = pipelineLanes.value[activeIndex.value + step]
  if (!step || !target)
    return
  event.preventDefault()
  showLane(target.key)
  nextTick(() => stepBar.value?.querySelector<HTMLElement>('[aria-selected="true"]')?.focus())
}

const searchInput = ref<HTMLInputElement>()
const searchWrap = ref<HTMLElement>()
onMounted(() => {
  searchInput.value = searchWrap.value?.querySelector('input') ?? undefined
})

// Back from a referral: put focus on its card so the arrow keys carry on from there.
watch(matching, async () => {
  const id = lastOpened.value
  // Wait for the list (it may still be loading) before giving up on the card.
  if (id == null || !referrals.value)
    return
  const referral = matching.value.find(r => r.id === id)
  if (referral) {
    const key = referralStatusGroupOf(referral.referralState)
    if (key === 'None')
      noneOpen.value = true
    else if (!isWide.value)
      activeLane.value = key
    // Its card may be past the rendered pages.
    laneLists[key].reveal(byLane.value[key].indexOf(referral))
  }
  await nextTick()
  const link = document.querySelector<HTMLAnchorElement>(`a.card-link[data-referral-id="${id}"]`)
  if (link) {
    link.focus({ preventScroll: true })
    link.scrollIntoView({ block: 'center' })
  }
  lastOpened.value = null
}, { immediate: true, flush: 'post' })

</script>

<template>
  <div class="flex flex-col gap-4">
    <PageHeader
      title="Referrals"
      description="Patients referred to partner clinics, from booth to outcome."
      :breadcrumbs="[{ label: 'Home', to: '/' }, { label: 'Referrals' }]"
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

    <!-- Search, then the other filters (folded away on phones until asked for). A quiet grey strip like FilterBar: the band colour is for headers. -->
    <div class="flex flex-col gap-2 border border-border bg-muted p-2 sm:flex-row sm:flex-wrap sm:items-center [&_[data-slot=input]]:bg-card [&_[data-slot=native-select]]:bg-card [&_[data-slot=select-trigger]]:bg-card">
      <div class="flex gap-2">
        <div ref="searchWrap" class="relative min-w-0 flex-1 sm:w-64 sm:flex-none">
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
            class="absolute top-1/2 right-1.5 -translate-y-1/2 p-1 text-muted-foreground hover:text-foreground touch:p-2"
            aria-label="Clear search"
            @click="filters.search = ''"
          >
            <PhX class="size-3.5" aria-hidden="true" />
          </button>
        </div>
        <Button
          variant="outline"
          class="shrink-0 bg-card sm:hidden"
          :aria-expanded="showFilters"
          aria-controls="referral-filters"
          @click="showFilters = !showFilters"
        >
          <PhFunnel aria-hidden="true" />
          Filters
          <span v-if="activeFilterCount" class="bg-primary px-1.5 text-xs font-bold text-primary-foreground tabular-nums">{{ activeFilterCount }}</span>
        </Button>
      </div>
      <div
        id="referral-filters"
        class="flex-col gap-2 sm:flex sm:flex-row sm:flex-wrap sm:items-center"
        :class="showFilters ? 'flex' : 'hidden'"
      >
        <NativeSelect v-model="filters.villageId" aria-label="Village" class="bg-card sm:w-40">
          <NativeSelectOption value="">
            All villages
          </NativeSelectOption>
          <NativeSelectOption v-for="v in villageCodes" :key="v.id" :value="v.id">
            {{ v.name }} ({{ v.code }})
          </NativeSelectOption>
        </NativeSelect>
        <NativeSelect v-model="filters.memberOnRunId" aria-label="PN on the run" class="bg-card sm:w-44">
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
        <NativeSelect v-model="filters.referralRunId" aria-label="Scheduled run" class="bg-card sm:w-52">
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
        <div class="flex flex-wrap gap-2">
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
        </div>
      </div>
      <Button
        v-if="hasFilters"
        variant="ghost"
        size="sm"
        class="self-start text-xs touch:h-10 sm:self-auto"
        @click="clearFilters"
      >
        Reset
      </Button>
    </div>

    <StateMessage v-if="isLoading" kind="loading" message="Loading referrals…" />
    <StateMessage v-else-if="isError && !referrals" kind="error" :message="describeLoadError(error, 'Couldn\'t load referrals. Check the connection and reload.')" />
    <div v-else-if="!enrichedReferrals.length" class="flex flex-col items-center gap-1 border border-border bg-card px-3 py-10 text-center" role="status">
      <p class="font-semibold">
        No referrals yet
      </p>
      <p class="text-xs text-muted-foreground touch:text-sm">
        Doctors and dentists add referrals from the consult form. They show up here for the PN team.
      </p>
    </div>
    <template v-else>
      <p v-if="hasFilters" class="flex flex-wrap items-center gap-2 text-xs text-muted-foreground touch:text-sm" role="status">
        {{ matching.length }} of {{ enrichedReferrals.length }} referrals match these filters.
      </p>

      <!-- Narrow screens: the steps of the flow, one lane shown at a time. -->
      <div
        v-if="!isWide"
        ref="stepBar"
        role="tablist"
        aria-label="Referral status"
        class="sticky top-[var(--app-header-h)] z-[2] grid grid-cols-4 gap-px border border-border bg-border shadow-sm"
        @keydown="onStepKeydown"
      >
        <button
          v-for="(lane, i) in pipelineLanes"
          :id="`referral-step-${lane.key}`"
          :key="lane.key"
          type="button"
          role="tab"
          :aria-selected="activeLane === lane.key"
          :aria-controls="`referral-lane-${lane.key}`"
          :tabindex="activeLane === lane.key ? 0 : -1"
          class="relative flex min-w-0 flex-col items-center bg-card px-1 pt-1.5 pb-2 text-center hover:bg-accent focus-visible:bg-accent focus-visible:outline-none"
          :class="activeLane === lane.key && 'bg-accent shadow-[inset_0_-3px_0_var(--color-primary)]'"
          @click="showLane(lane.key)"
        >
          <span class="text-lg leading-tight font-bold tabular-nums" :class="lane.count === 0 && 'text-muted-foreground'">{{ lane.count }}</span>
          <span class="w-full truncate text-xs font-bold text-chrome">{{ lane.label }}</span>
          <PhCaretRight
            v-if="i < pipelineLanes.length - 1"
            class="absolute top-1/2 -right-2 z-[1] size-4 -translate-y-1/2 border border-border bg-card p-0.5 text-muted-foreground"
            aria-hidden="true"
          />
        </button>
      </div>

      <div
        ref="board"
        class="grid grid-cols-1 gap-3 lg:grid-cols-4 lg:items-stretch"
        aria-keyshortcuts="ArrowDown ArrowUp ArrowLeft ArrowRight Home End"
        @keydown="onBoardKeydown"
      >
        <section
          v-for="(lane, i) in shownLanes"
          :id="`referral-lane-${lane.key}`"
          :key="lane.key"
          :data-lane="lane.key"
          :role="isWide ? undefined : 'tabpanel'"
          :aria-labelledby="isWide ? `referral-lane-${lane.key}-title` : `referral-step-${lane.key}`"
          class="flex min-w-0 flex-col border border-border bg-muted/50"
        >
          <!-- Lane heading: sticks under the app bar while the board scrolls. Narrow screens name the lane in the step bar, so only its detail shows. -->
          <header
            v-if="isWide || lane.detail"
            class="flex items-center gap-2 border-b border-border bg-band px-2.5 py-1.5"
            :class="isWide && 'sticky top-[var(--app-header-h)] z-[2]'"
          >
            <h2 :id="`referral-lane-${lane.key}-title`" class="min-w-0 flex-1 truncate text-sm font-bold text-chrome" :class="!isWide && 'sr-only'">
              {{ lane.label }}
              <span class="ml-1 font-semibold text-muted-foreground tabular-nums">{{ lane.count }}</span>
            </h2>
            <span v-if="lane.detail" class="truncate text-xs text-muted-foreground">{{ lane.detail }}</span>
            <PhCaretRight v-if="isWide && i < shownLanes.length - 1" class="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
          </header>

          <ul v-if="lane.count" class="flex flex-col gap-2 p-2" :aria-label="`${lane.label} referrals`">
            <li v-for="r in lane.visible" :key="r.id">
              <ReferralCard v-model:selected-tags="filters.tags" :referral="r" :member-on-run-name="memberName(r.memberOnRunId)" />
            </li>
          </ul>
          <p v-else class="px-3 py-8 text-center text-xs text-muted-foreground touch:text-sm">
            {{ hasFilters ? 'None match these filters.' : `No referrals are ${lane.label.toLowerCase()}.` }}
          </p>
          <InfiniteListSentinel
            v-if="lane.count"
            :has-more="lane.hasMore"
            :shown="lane.visible.length"
            :total="lane.count"
            noun="referrals"
            @more="laneLists[lane.key].showMore()"
          />

          <!-- Narrow screens: step to the neighbouring lanes from the end of this one. -->
          <nav v-if="!isWide && (previousLane || nextLane)" aria-label="Other statuses" class="mt-auto flex gap-2 border-t border-border p-2">
            <Button v-if="previousLane" variant="outline" class="bg-card" @click="showLane(previousLane.key)">
              <PhCaretLeft aria-hidden="true" /> {{ previousLane.label }} ({{ previousLane.count }})
            </Button>
            <Button v-if="nextLane" variant="outline" class="ml-auto bg-card" @click="showLane(nextLane.key)">
              {{ nextLane.label }} ({{ nextLane.count }}) <PhCaretRight aria-hidden="true" />
            </Button>
          </nav>
        </section>
      </div>

      <!-- Referrals marked None are out of the flow: kept under the board, folded. -->
      <section v-if="noneLane.count" class="border border-border bg-muted/50" aria-labelledby="referral-lane-None-title">
        <button
          type="button"
          class="flex w-full items-center gap-2 bg-band px-2.5 py-2 text-left hover:bg-accent focus-visible:bg-accent focus-visible:outline-none"
          :aria-expanded="noneOpen"
          aria-controls="referral-lane-None"
          @click="noneOpen = !noneOpen"
        >
          <PhCaretRight class="size-4 shrink-0 text-muted-foreground transition-transform" :class="noneOpen && 'rotate-90'" aria-hidden="true" />
          <h2 id="referral-lane-None-title" class="shrink-0 text-sm font-bold whitespace-nowrap text-chrome">
            Status None <span class="ml-1 font-semibold text-muted-foreground tabular-nums">{{ noneLane.count }}</span>
          </h2>
          <span class="hidden truncate text-xs text-muted-foreground sm:inline">Not in the New → Completed flow</span>
        </button>
        <div v-if="noneOpen" id="referral-lane-None" data-lane="None" @keydown="onBoardKeydown">
          <ul class="grid grid-cols-1 gap-2 p-2 sm:grid-cols-2 lg:grid-cols-4" aria-label="Referrals with status None">
            <li v-for="r in noneLane.visible" :key="r.id">
              <ReferralCard v-model:selected-tags="filters.tags" :referral="r" :member-on-run-name="memberName(r.memberOnRunId)" />
            </li>
          </ul>
          <InfiniteListSentinel
            :has-more="noneLane.hasMore"
            :shown="noneLane.visible.length"
            :total="noneLane.count"
            noun="referrals"
            @more="laneLists.None.showMore()"
          />
        </div>
      </section>
    </template>
  </div>
</template>
