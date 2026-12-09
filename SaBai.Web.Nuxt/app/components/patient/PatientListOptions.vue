<script setup lang="ts">
import { PhSlidersHorizontal } from '@phosphor-icons/vue'
import type { PatientJourneyStatus } from '~/utils/journey'
import type { TagMatchMode } from '~/utils/patient'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { collectUniqueTags, hasTagSelected, toggleTagSelection } from '~/utils/patient'

/**
 * Everything that narrows or dresses the patient list, behind one button:
 * the tag and status filters and the row options (arrival time & tags, clinic
 * journey). It
 * sits in the list's own header, so the list needs no toolbar above it. The
 * button counts the filters in force, so a filtered list is never silent.
 */
const tags = defineModel<string[]>('tags', { default: () => [] })
const matchMode = defineModel<TagMatchMode>('matchMode', { default: 'any' })
const statuses = defineModel<PatientJourneyStatus[]>('statuses', { default: () => [] })

const props = defineProps<{
  /** Tags in use on the listed patients, merged with the clinic's known tags. */
  availableTags: readonly string[]
  /** Whether rows show arrival time, time in clinic and tags. */
  showDetails: boolean
  /** Whether rows show the clinic journey (the station steps). */
  showJourney: boolean
}>()
const emit = defineEmits<{ toggleDetails: [], toggleJourney: [] }>()

/** The row options, each a switch. */
const rowOptions = computed(() => [
  { key: 'details', label: 'Show arrival time & tags', on: props.showDetails, toggle: () => emit('toggleDetails') },
  { key: 'journey', label: 'Show clinic journey', on: props.showJourney, toggle: () => emit('toggleJourney') },
])

const { data: knownTags } = useTags()
const allTags = computed(() => collectUniqueTags([knownTags.value, props.availableTags, tags.value]))

/** A search box only earns its space once the tags no longer fit at a glance. */
const SEARCH_FROM = 13
const search = ref('')
const shownTags = computed(() => {
  const q = search.value.trim().toLowerCase()
  return q ? allTags.value.filter(t => t.toLowerCase().includes(q)) : allTags.value
})

const activeCount = computed(() => tags.value.length + statuses.value.length)

function toggleStatus(value: PatientJourneyStatus) {
  statuses.value = statuses.value.includes(value)
    ? statuses.value.filter(v => v !== value)
    : [...statuses.value, value]
}

function clear() {
  tags.value = []
  statuses.value = []
}

const chip = 'border px-1.5 py-0.5 text-left text-xs focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring touch:px-2 touch:py-1.5 touch:text-sm'
const chipState = (on: boolean) =>
  on ? 'border-primary bg-primary text-primary-foreground' : 'border-input bg-card hover:bg-accent'
</script>

<template>
  <Popover>
    <PopoverTrigger as-child>
      <Button
        variant="outline"
        size="sm"
        class="bg-card font-normal"
        :class="activeCount > 0 && 'border-primary/60'"
        :aria-label="`Filter and view options${activeCount ? ` (${activeCount} filter${activeCount === 1 ? '' : 's'} on)` : ''}`"
      >
        <PhSlidersHorizontal aria-hidden="true" />
        Filter &amp; view
        <Badge v-if="activeCount > 0" variant="default" class="h-5 min-w-5 px-1 text-[0.8125rem] leading-none">
          {{ activeCount }}
        </Badge>
      </Button>
    </PopoverTrigger>

    <PopoverContent align="end" class="max-h-(--reka-popover-content-available-height) w-80 gap-3 overflow-y-auto p-3">
      <section class="flex flex-col gap-1.5" aria-labelledby="plo-tags">
        <div class="flex items-center justify-between gap-2">
          <h3 id="plo-tags" class="text-xs font-bold text-chrome">
            Tags
          </h3>
          <div v-if="tags.length > 1" class="inline-flex border border-border text-[0.875rem]" role="group" aria-label="Tag match mode">
            <button
              v-for="mode in (['any', 'all'] as const)"
              :key="mode"
              type="button"
              class="px-1.5 py-0.5 font-semibold"
              :class="matchMode === mode ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground'"
              :aria-pressed="matchMode === mode"
              :title="mode === 'any' ? 'Patients with any selected tag' : 'Patients with every selected tag'"
              @click="matchMode = mode"
            >
              Match {{ mode }}
            </button>
          </div>
        </div>
        <Input
          v-if="allTags.length >= SEARCH_FROM"
          v-model="search"
          type="search"
          placeholder="Search tags…"
          aria-label="Search tags"
          class="h-7 text-xs"
          autocomplete="off"
        />
        <div v-if="shownTags.length" class="flex max-h-32 flex-wrap gap-1 overflow-y-auto">
          <button
            v-for="tag in shownTags"
            :key="tag"
            type="button"
            :class="[chip, chipState(hasTagSelected(tags, tag))]"
            :aria-pressed="hasTagSelected(tags, tag)"
            @click="tags = toggleTagSelection(tags, tag)"
          >
            {{ tag }}
          </button>
        </div>
        <p v-else class="text-xs text-muted-foreground">
          {{ allTags.length ? 'No matching tags.' : 'No tags in use yet.' }}
        </p>
      </section>

      <section class="flex flex-col gap-1.5 border-t border-border pt-2.5" aria-labelledby="plo-status">
        <h3 id="plo-status" class="text-xs font-bold text-chrome">
          Status
        </h3>
        <div class="flex flex-wrap gap-1">
          <button
            v-for="opt in PATIENT_JOURNEY_STATUS_OPTIONS"
            :key="opt.value"
            type="button"
            :class="[chip, chipState(statuses.includes(opt.value))]"
            :aria-pressed="statuses.includes(opt.value)"
            @click="toggleStatus(opt.value)"
          >
            {{ opt.label }}
          </button>
        </div>
      </section>

      <section class="flex flex-col gap-2 border-t border-border pt-2.5" aria-label="Row options">
        <button
          v-for="opt in rowOptions"
          :key="opt.key"
          type="button"
          role="switch"
          :aria-checked="opt.on"
          class="flex w-full items-center justify-between gap-3 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring touch:min-h-11"
          @click="opt.toggle()"
        >
          <span class="flex flex-col">
            <span class="text-xs font-bold text-chrome">{{ opt.label }}</span>
            <span class="text-xs text-muted-foreground">On every row</span>
          </span>
          <span
            class="flex h-5 w-9 shrink-0 items-center border p-0.5 transition-colors motion-reduce:transition-none"
            :class="opt.on ? 'justify-end border-primary bg-primary' : 'justify-start border-input bg-muted'"
            aria-hidden="true"
          >
            <span class="size-3.5 bg-card shadow-sm" />
          </span>
        </button>
      </section>

      <div v-if="activeCount > 0" class="flex items-center justify-between border-t border-border pt-2">
        <span class="text-xs text-muted-foreground">{{ activeCount }} filter{{ activeCount === 1 ? '' : 's' }} on</span>
        <button type="button" class="text-xs font-semibold text-primary hover:underline" @click="clear">
          Clear filters
        </button>
      </div>
    </PopoverContent>
  </Popover>
</template>
