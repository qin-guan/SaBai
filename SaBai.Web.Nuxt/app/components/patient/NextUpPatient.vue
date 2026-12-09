<script setup lang="ts">
import { PhArrowRight } from '@phosphor-icons/vue'
import { Button } from '@/components/ui/button'
import type { PatientWithLatestVisitItem } from '~/composables/usePatientData'

/**
 * The first patient in a station's queue, shown large above the rest so staff
 * can call them and open the station's form in one tap.
 */
const props = defineProps<{
  patient: PatientWithLatestVisitItem
  /** Where "Start" goes: the station's form for this visit. */
  to: string
  /** The action, e.g. "Start vitals". */
  actionLabel: string
  /** Arrival time ("09:42"), when known. */
  arrived?: string
  /** Time waited so far ("18 min"), when known. */
  waited?: string
  /** Waiting long enough that it should stand out. */
  long?: boolean
}>()
</script>

<template>
  <section
    class="flex flex-col gap-3 border-b border-success/30 bg-success-subtle px-3 py-3 sm:flex-row sm:items-center sm:gap-4 sm:px-4"
    aria-labelledby="next-up-name"
  >
    <div class="flex min-w-0 flex-1 items-center gap-3">
      <span class="flex size-14 shrink-0 overflow-hidden [&>*]:size-full!">
        <PatientPhoto :patient-id="props.patient.id" :has-photo="props.patient.hasPhoto" :size="56" alt="" />
      </span>
      <div class="min-w-0">
        <p class="flex min-w-0 items-center gap-2">
          <span id="next-up-name" class="min-w-0 truncate text-xl font-bold">{{ props.patient.name }}</span>
          <span class="shrink-0 rounded-full bg-success px-2 py-0.5 text-xs font-bold text-white">Next up</span>
          <AllergyFlag :allergy="props.patient.drugAllergy" class="max-w-[50%] shrink-0" />
        </p>
        <p class="flex flex-wrap items-center gap-x-2 text-sm text-muted-foreground">
          <PatientCode
            :id="props.patient.id"
            class="font-semibold text-foreground"
            :village-code="props.patient.villageCode"
            :village-color-hex="props.patient.villageColorHex"
            :display-id="props.patient.displayId"
          />
          <span>{{ calculateAge(props.patient.dateOfBirth) }} y <span class="capitalize">{{ props.patient.gender }}</span></span>
          <span v-if="props.arrived" class="tabular-nums">Arrived <span class="text-foreground">{{ props.arrived }}</span></span>
          <span
            v-if="props.waited"
            class="tabular-nums font-semibold"
            :class="props.long ? 'text-warning' : 'text-foreground'"
          >Waiting {{ props.waited }}</span>
        </p>
      </div>
    </div>
    <Button as-child size="lg" class="h-12 shrink-0 px-6 text-base max-sm:w-full">
      <NuxtLink :to="props.to">
        {{ props.actionLabel }} <PhArrowRight aria-hidden="true" />
      </NuxtLink>
    </Button>
  </section>
</template>
