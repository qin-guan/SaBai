<script setup lang="ts">
import { formatPatientName } from '~/utils/patient'
import PatientPhoto from '~/classic/components/PatientPhoto.vue'

/**
 * Page heading with the patient's photo beside the title, so staff can confirm
 * who they are charting. Used on the station screens (vitals, consults, dental,
 * vision); the title goes in the default slot (an `<h1>` is rendered around it),
 * extra content below the title in `subtitle`, and buttons in `actions`.
 */
defineProps<{
  patientId: string
  hasPhoto?: boolean
  /** Patient name, for the photo's alt text. */
  patientName: string
  /** Matches the other station headings (`mb-8`); `compact` is `mb-6`. */
  compact?: boolean
  titleClass?: string
}>()
</script>

<template>
  <div class="flex flex-wrap items-center gap-4" :class="compact ? 'mb-6' : 'mb-8'">
    <PatientPhoto
      :patientId="patientId"
      :hasPhoto="hasPhoto"
      :height="64"
      :width="64"
      :alt="formatPatientName(patientName)"
      className="h-16 w-16 max-w-none shrink-0 rounded-lg border border-slate-200 object-cover"
    />
    <div class="min-w-0 flex-1">
      <h1 :class="titleClass ?? 'text-3xl font-bold text-slate-900'">
        <slot />
      </h1>
      <slot name="subtitle" />
    </div>
    <slot name="actions" />
  </div>
</template>
