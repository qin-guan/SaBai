<script setup lang="ts">
import PatientSearchResultItem from '~/classic/components/interactive/PatientSearchResultItem.vue'
import type { SaBaiAPIEndpointsPatientsListGetItem } from '@sabai/sdk/types'

withDefaults(
  defineProps<{
    searchText: string
    filteredPatients: SaBaiAPIEndpointsPatientsListGetItem[]
    isLoading: boolean
    isRefetching: boolean
    isError?: boolean
    onSelect: () => void
    getPatientLink?: (patientId: string) => string
  }>(),
  { isError: false, getPatientLink: undefined },
)
</script>

<template>
  <div
    v-if="searchText.trim() !== ''"
    class="absolute top-full left-0 right-0 px-2 py-1 bg-neutral-50 border border-neutral-100 rounded-md shadow-lg"
  >
    <!--
      The list is fetched again in the background every few seconds: results
      already found stay on screen meanwhile. Only "no match" waits for the
      refresh, since the patient may have just been registered elsewhere.
    -->
    <p v-if="isLoading || (isRefetching && filteredPatients.length === 0)" class="text-sm text-neutral-500">Loading patients...</p>
    <p v-else-if="isError && filteredPatients.length === 0" class="text-sm text-red-500">
      Unable to load patients. Please try again.
    </p>
    <p v-else-if="filteredPatients.length === 0" class="text-sm text-neutral-500">No matching patients found.</p>
    <div v-else class="flex flex-col gap-1 max-h-[77vh] overflow-y-auto">
      <p v-if="isError" class="text-sm text-red-500">
        Unable to refresh patients: this list may be out of date.
      </p>
      <PatientSearchResultItem
        v-for="patient in filteredPatients"
        :key="patient.id"
        :patient="patient"
        :on-select="onSelect"
        :link-path="getPatientLink?.(patient.id)"
      />
    </div>
  </div>
</template>
