<script setup lang="ts">
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'

const range = defineModel<DateRange>({ required: true })

const error = computed(() => rangeError(range.value.from, range.value.to))
const today = lastDays(1).to
const activeDays = computed(() =>
  RANGE_PRESETS.find((p) => {
    const preset = lastDays(p.days)
    return preset.from === range.value.from && preset.to === range.value.to
  })?.days,
)
</script>

<template>
  <div class="flex flex-wrap items-end gap-3">
    <div role="group" aria-label="Quick ranges" class="flex max-w-full flex-wrap border border-band-border bg-card">
      <button
        v-for="preset in RANGE_PRESETS"
        :key="preset.days"
        type="button"
        class="flex h-7 items-center px-2.5 text-xs font-semibold whitespace-nowrap touch:h-11 touch:px-3 touch:text-sm"
        :class="activeDays === preset.days ? 'bg-chrome text-white' : 'text-chrome hover:bg-accent'"
        :aria-pressed="activeDays === preset.days"
        @click="range = lastDays(preset.days)"
      >
        Last {{ preset.label }}
      </button>
    </div>
    <FormField v-slot="{ id }" label="From">
      <Input :id="id" v-model="range.from" type="date" :max="range.to || today" />
    </FormField>
    <FormField v-slot="{ id }" label="To">
      <Input :id="id" v-model="range.to" type="date" :min="range.from || undefined" :max="today" />
    </FormField>
    <p v-if="!error" class="pb-1.5 text-xs text-muted-foreground touch:text-sm">
      {{ daysInRange(range.from, range.to) }} days
    </p>
    <p v-else role="alert" class="w-full text-xs text-destructive touch:text-sm">
      {{ error }}
    </p>
  </div>
</template>
