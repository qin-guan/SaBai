<script setup lang="ts">
import PatientPhoto from '~/classic/components/PatientPhoto.vue'

/**
 * Patient card for use inside PatientCardList: photo on the left, with the patient code,
 * name and any page-specific details or actions stacked on the right.
 * @param patientId - The patient's id, used to load their photo.
 * @param hasPhoto - Whether the patient record has a photo.
 * @slot patientCode - The patient's ID or code, e.g. a PatientCode component.
 * @param name - The patient's name.
 * @slot default - Page-specific details and actions shown below the name.
 */
defineProps<{
  patientId: string
  hasPhoto: boolean
  name: string
}>()

defineSlots<{
  patientCode?: () => unknown
  default?: () => unknown
}>()
</script>

<template>
  <li class="flex items-center gap-4 p-4">
    <PatientPhoto :patientId="patientId" :hasPhoto="hasPhoto" />
    <div class="flex min-w-0 flex-1 flex-col items-start gap-2">
      <div class="text-xs font-medium text-slate-500"><slot name="patientCode" /></div>
      <div class="break-words text-sm font-medium text-slate-900">{{ name }}</div>
      <slot />
    </div>
  </li>
</template>
