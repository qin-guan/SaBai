<script setup lang="ts">
import { PhCaretDown } from '@phosphor-icons/vue'
import { Input } from '@/components/ui/input'

/**
 * Picks the days to look at and what to set them against: the days just
 * before, the same dates last year, or an earlier clinic starting on a chosen
 * date (the clinic runs twice a year, not always on the same dates).
 */
const range = defineModel<DateRange>({ required: true })
const compareMode = defineModel<CompareMode>('compareMode', { required: true })
const compareFrom = defineModel<string>('compareFrom', { required: true })
const age = defineModel<AgeGroup>('age', { required: true })

const error = computed(() => rangeError(range.value.from, range.value.to))
const today = lastDays(1).to
const days = computed(() => (error.value ? 0 : daysInRange(range.value.from, range.value.to)))
const activeDays = computed(() =>
  RANGE_PRESETS.find((p) => {
    const preset = lastDays(p.days)
    return preset.from === range.value.from && preset.to === range.value.to
  })?.days,
)
const comparison = computed(() => comparisonRange(range.value, compareMode.value, compareFrom.value))

const compareChoices = computed<{ mode: CompareMode, label: string }[]>(() => [
  { mode: 'previous', label: days.value ? previousPeriodLabel(days.value) : 'Days before' },
  { mode: 'year', label: 'Last year' },
  { mode: 'custom', label: 'Another date' },
  { mode: 'none', label: 'Off' },
])

function choose(mode: CompareMode) {
  // Start from last year's dates, which is usually close to the earlier clinic.
  if (mode === 'custom' && !compareFrom.value && !error.value)
    compareFrom.value = yearBefore(range.value.from)
  compareMode.value = mode
}

// Age group and comparison sit behind "More options"; a one-line summary says what is set.
const showOptions = ref(false)
const optionsSummary = computed(() => {
  const who = AGE_GROUPS.find(g => g.value === age.value)?.label ?? 'All'
  const vs = compareMode.value === 'none'
    ? 'no comparison'
    : comparison.value
      ? `vs ${rangeLabel(comparison.value)}`
      : `vs ${compareChoices.value.find(c => c.mode === compareMode.value)?.label.toLowerCase()}`
  return `${who} · ${vs}`
})

const SEGMENT = 'flex h-7 min-w-0 flex-1 items-center justify-center px-2.5 text-xs font-semibold whitespace-nowrap sm:flex-none touch:h-11 touch:px-3 touch:text-sm'
const segmentState = (on: boolean) => (on ? 'bg-chrome text-white' : 'text-chrome hover:bg-accent')
</script>

<template>
  <div class="grid gap-3">
    <div class="flex flex-wrap items-end gap-x-3 gap-y-2">
      <div role="group" aria-label="Quick ranges" class="flex w-full border border-band-border bg-card sm:w-auto">
        <button
          v-for="preset in RANGE_PRESETS"
          :key="preset.days"
          type="button"
          :class="[SEGMENT, segmentState(activeDays === preset.days), 'max-[339px]:px-1']"
          :aria-pressed="activeDays === preset.days"
          @click="range = lastDays(preset.days)"
        >
          {{ preset.label }}
        </button>
      </div>
      <div class="grid w-full gap-2 min-[340px]:grid-cols-2 sm:flex sm:w-auto sm:gap-3">
        <FormField v-slot="{ id }" label="From" class="min-w-0">
          <Input :id="id" v-model="range.from" type="date" class="min-w-0" :max="range.to || today" />
        </FormField>
        <FormField v-slot="{ id }" label="To" class="min-w-0">
          <Input :id="id" v-model="range.to" type="date" class="min-w-0" :min="range.from || undefined" :max="today" />
        </FormField>
      </div>
      <p v-if="!error" class="text-xs text-muted-foreground sm:pb-1.5 touch:text-sm">
        {{ days }} {{ days === 1 ? 'day' : 'days' }}
      </p>
      <p v-else role="alert" class="w-full text-xs text-destructive touch:text-sm">
        {{ error }}
      </p>
    </div>

    <div class="flex flex-wrap items-center gap-x-2 gap-y-1 border-t border-border pt-2">
      <button
        type="button"
        class="inline-flex min-h-9 items-center gap-1.5 text-xs font-semibold text-primary hover:underline touch:min-h-11 touch:text-sm"
        :aria-expanded="showOptions"
        aria-controls="analytics-more-options"
        @click="showOptions = !showOptions"
      >
        {{ showOptions ? 'Fewer options' : 'More options' }}
        <PhCaretDown class="size-3.5 transition-transform motion-reduce:transition-none" :class="showOptions && 'rotate-180'" aria-hidden="true" />
      </button>
      <span class="text-xs text-muted-foreground touch:text-sm" data-options-summary>{{ optionsSummary }}</span>
    </div>

    <div v-show="showOptions" id="analytics-more-options" class="grid gap-3">
    <div>
      <p id="analytics-age-label" class="mb-1 text-xs font-semibold touch:text-sm">
        Patients
      </p>
      <div role="group" aria-labelledby="analytics-age-label" class="flex w-full border border-band-border bg-card sm:w-fit" data-age-groups>
        <button
          v-for="group in AGE_GROUPS"
          :key="group.value"
          type="button"
          :class="[SEGMENT, segmentState(age === group.value), 'max-[339px]:px-1']"
          :aria-pressed="age === group.value"
          :data-age-group="group.value"
          @click="age = group.value"
        >
          {{ group.label }}
        </button>
      </div>
    </div>

    <div class="flex flex-wrap items-end gap-x-3 gap-y-2 border-t border-border pt-3">
      <div class="w-full sm:w-auto">
        <p id="analytics-compare-label" class="mb-1 text-xs font-semibold touch:text-sm">
          Compare with
        </p>
        <div role="group" aria-labelledby="analytics-compare-label" class="grid w-full grid-cols-2 border border-band-border bg-card sm:flex sm:w-auto" data-compare-modes>
          <button
            v-for="choice in compareChoices"
            :key="choice.mode"
            type="button"
            :class="[SEGMENT, segmentState(compareMode === choice.mode)]"
            :aria-pressed="compareMode === choice.mode"
            :data-compare-mode="choice.mode"
            @click="choose(choice.mode)"
          >
            {{ choice.label }}
          </button>
        </div>
      </div>
      <FormField v-if="compareMode === 'custom'" v-slot="{ id }" label="Earlier days start on" class="w-full sm:w-auto">
        <Input :id="id" v-model="compareFrom" type="date" :max="today" />
      </FormField>
      <p v-if="comparison" class="w-full text-xs text-muted-foreground sm:w-auto sm:pb-1.5 touch:text-sm" data-compare-range>
        Against {{ rangeLabel(comparison) }}
      </p>
      <p v-else-if="compareMode === 'custom' && !error" class="w-full text-xs text-muted-foreground sm:w-auto sm:pb-1.5 touch:text-sm">
        Choose the first day of the earlier clinic.
      </p>
    </div>
    </div>
  </div>
</template>
