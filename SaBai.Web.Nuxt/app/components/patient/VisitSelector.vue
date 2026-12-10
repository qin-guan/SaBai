<script setup lang="ts">
import type { SaBaiAPIEndpointsPatientsVisitsGetItem } from '@sabai/sdk/types'
import { Label } from '@/components/ui/label'
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select'

/**
 * Visit picker shown above every station form. A blue strip meant to sit
 * flush under the patient banner (no top border, no margin), so the banner
 * and the visit read as one "who, and which visit" block.
 */
const model = defineModel<string>({ required: true })
const props = defineProps<{
  visits: SaBaiAPIEndpointsPatientsVisitsGetItem[] | undefined
  /** e.g. "Filling up vitals form for visit on" */
  summaryPrefix?: string
  /** Shown when the patient has no visits. */
  emptyMessage: string
}>()
const id = useId()
const selected = computed(() => props.visits?.find(v => v.id.toString() === model.value))
</script>

<template>
  <div class="border border-t-0 border-band-border bg-band px-3 py-2">
    <StateMessage v-if="!props.visits || props.visits.length === 0" kind="warning" :message="props.emptyMessage" />
    <div v-else class="flex flex-col gap-2 lg:flex-row lg:items-center lg:gap-4">
      <div class="flex min-w-0 flex-col gap-1 sm:flex-row sm:items-center sm:gap-3">
        <Label :for="id" class="font-semibold whitespace-nowrap">Visit</Label>
        <div class="w-full sm:w-72">
          <NativeSelect :id="id" v-model="model" class="bg-card">
            <NativeSelectOption value="">
              Choose a visit
            </NativeSelectOption>
            <NativeSelectOption v-for="visit in props.visits" :key="visit.id" :value="visit.id.toString()">
              #{{ props.visits.length - props.visits.indexOf(visit) }} · {{ formatVisitDate(visit.date) }} · {{ visit.villageName }}
            </NativeSelectOption>
          </NativeSelect>
        </div>
      </div>
      <!-- The visit's journey sits beside the picker (one strip instead of two). -->
      <div v-if="$slots.default" class="min-w-0 border-band-border lg:flex-1 lg:border-l lg:pl-4">
        <slot />
      </div>
      <p v-if="props.summaryPrefix" class="sr-only" aria-live="polite">
        {{ props.summaryPrefix }} {{ selected ? formatVisitDate(selected.date) : '-' }}
      </p>
    </div>
  </div>
</template>
