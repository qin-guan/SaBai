<script lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'

/*
 * In SaBai.Web this component is part of the page's layout (`getLayout`), so
 * React keeps it, and the text typed in its search box, while the user moves
 * between pages that have it, and drops it on a page that does not. Here each
 * page renders its own copy, so the text is held outside the copies and is
 * cleared once a navigation leaves none mounted.
 */
const searchText = ref('')
let mountedCopies = 0
</script>

<script setup lang="ts">
import SearchInput from '~/classic/components/interactive/inputs/SearchInput.vue'
import { usePatients } from '~/classic/lib/context/PatientsContext'
import PatientSearchResults from '~/classic/components/interactive/PatientSearchResults.vue'
import useDebounce from '~/classic/hooks/useDebounce'
import { createPatientSearch } from '~/classic/lib/utils/patient-search'

defineProps<{
  getPatientLink?: (patientId: string) => string
}>()

onMounted(() => {
  mountedCopies++
})
onBeforeUnmount(() => {
  mountedCopies--
  setTimeout(() => {
    if (mountedCopies === 0) searchText.value = ''
  })
})

const setSearchText = (text: string) => {
  searchText.value = text
}
const debouncedSearchText = useDebounce(searchText, 300)
const { patientsById, isLoading, isRefetching, isError, refreshIfOlderThan } = usePatients()

// A search is most often for a patient another device has just registered:
// starting one fetches the list again unless it is only seconds old.
watch(searchText, (text, previous) => {
  if (text.trim() !== '' && previous.trim() === '') refreshIfOlderThan(3000)
})

const search = computed(() =>
  createPatientSearch(Object.values(patientsById.value)),
)
const filteredPatients = computed(() => search.value(debouncedSearchText.value))
</script>

<template>
  <div class="min-h-screen flex flex-col">
    <!-- top menu -->
    <div class="sticky top-0 z-1">
      <div class="relative flex flex-row p-2 bg-neutral-75 shadow-lg">
        <!-- search input -->
        <SearchInput :search-text="searchText" :set-search-text="setSearchText" />
        <PatientSearchResults
          :search-text="debouncedSearchText"
          :filtered-patients="filteredPatients"
          :is-loading="isLoading"
          :is-refetching="isRefetching"
          :is-error="isError"
          :on-select="() => setSearchText('')"
          :get-patient-link="getPatientLink"
        />
      </div>
    </div>
    <div class="flex-1">
      <slot />
    </div>
  </div>
</template>
