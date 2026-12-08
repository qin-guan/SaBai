<script setup lang="ts">
import { useQuery } from '@tanstack/vue-query'
import { saBaiAPIEndpointsMedicationStockWithBrandGetEndpointQueryOptions } from '#classic/sdk-hooks'
import PageHeader from '~/classic/components/PageHeader.vue'
import Button from '~/classic/components/interactive/Button/Button.vue'
import LoadingSpinner from '~/classic/components/LoadingSpinner.vue'
import CreateModal from '~/classic/components/medication-stock/CreateModal.vue'
import SplittingModal from '~/classic/components/medication-stock/SplittingModal.vue'
import StockRow from '~/classic/components/medication-stock/StockRow.vue'
import SearchInput from '~/classic/components/interactive/inputs/SearchInput.vue'
import TableHeader from '~/classic/components/TableHeader.vue'
import { filterStock } from '~/classic/lib/utils/medication-stock'
import { apiConfig } from '~/classic/lib/api/config'
import { paths } from '~/classic/utils/paths'
import type { MedicationStockWithBrandAndActiveIngredient } from '~/classic/types/medication-stock'

definePageMeta({ layout: 'classic' })

// Header
const modalIsOpen = ref<boolean>(false)
const setModalIsOpen = (value: boolean) => {
  modalIsOpen.value = value
}

const {
  data: stock,
  isLoading,
  isError,
} = useQuery(
  saBaiAPIEndpointsMedicationStockWithBrandGetEndpointQueryOptions(apiConfig),
)

// The API returns the whole list, so the search filters it here.
const searchText = ref('')
const setSearchText = (text: string) => {
  searchText.value = text
}
const search = computed(() => searchText.value.trim())
const filteredStock = computed(() =>
  stock.value ? filterStock(stock.value, search.value) : [],
)

const splittingStock = ref<MedicationStockWithBrandAndActiveIngredient | null>(
  null,
)
const setSplittingStock = (
  value: MedicationStockWithBrandAndActiveIngredient | null,
) => {
  splittingStock.value = value
}
</script>

<template>
  <div class="min-h-screen flex-1 p-8">
    <CreateModal v-if="modalIsOpen" :setModalIsOpen="setModalIsOpen" />
    <PageHeader
      :breadcrumbs="[
        { label: 'Home', href: paths.home() },
        { label: 'Medication Stock' },
      ]"
      title="Medication Stock"
      description="Manage medication stock."
    >
      <template #actions>
        <Button
          :onClick="() => setModalIsOpen(true)"
          title="Add Stock"
          colour="indigo"
        />
      </template>
    </PageHeader>
    <SearchInput
      :searchText="searchText"
      :setSearchText="setSearchText"
      ariaLabel="Search medication stock"
      placeholder="Search ingredient, brand, location or remarks…"
      className="mb-4"
    />
    <h1 v-if="isError" class="text-red-500">An error has occurred!</h1>
    <LoadingSpinner
      v-else-if="isLoading"
      message="Loading stock..."
      className="p-12"
    />
    <div
      v-else-if="!stock || stock.length === 0"
      class="p-12 text-center text-slate-500"
    >
      No stock found. Seed the database or add a new record.
    </div>
    <div
      v-else-if="filteredStock.length === 0"
      class="p-12 text-center text-slate-500"
    >
      No stock matches your search.
    </div>
    <div v-else class="overflow-x-auto">
      <SplittingModal
        v-if="splittingStock"
        :onClose="() => setSplittingStock(null)"
        :stock="splittingStock"
      />
      <table class="min-w-full divide-y divide-slate-200">
        <TableHeader
          :headers="[
            'Active Ingredient',
            'Brand',
            'Location',
            'On hand',
            'Reserved',
            'Available',
            'Expiry',
            'State',
            'Remarks',
            'Actions',
          ]"
        />
        <tbody class="bg-white divide-y divide-slate-200">
          <StockRow
            v-for="item in filteredStock"
            :key="item.id"
            :setSplittingStock="setSplittingStock"
            :item="item"
          />
        </tbody>
      </table>
    </div>
    <div class="mt-8">
      <button
        type="submit"
        class="mb-2 flex-1 px-4 py-2 rounded-lg bg-indigo-600 text-white hover:bg-indigo-700 mr-3"
      >
        <NuxtLink
          :to="paths.medicationBrands()"
          class="group flex items-center p-2 rounded-md"
        >
          <span>Manage Brands</span>
        </NuxtLink>
      </button>
      <button
        type="submit"
        class="flex-1 px-4 py-2 rounded-lg bg-indigo-600 text-white hover:bg-indigo-700 mr-3"
      >
        <NuxtLink
          :to="paths.medicationActiveIngredients()"
          class="group flex items-center p-2 rounded-md"
        >
          <span>Manage Active Ingredients</span>
        </NuxtLink>
      </button>
    </div>
  </div>
</template>
