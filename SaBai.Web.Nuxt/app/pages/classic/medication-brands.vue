<script setup lang="ts">
import { computed } from 'vue'
import { useQuery } from '@tanstack/vue-query'
import {
  saBaiAPIEndpointsMedicationBrandsListGetEndpointQueryOptions,
  saBaiAPIEndpointsMedicationIngredientsListGetEndpointQueryOptions,
} from '#classic/sdk-hooks'
import { apiConfig } from '~/classic/lib/api/config'
import { paths } from '~/classic/utils/paths'
import PageHeader from '~/classic/components/PageHeader.vue'
import LoadingSpinner from '~/classic/components/LoadingSpinner.vue'
import TableHeader from '~/classic/components/TableHeader.vue'
import BrandRow from '~/classic/components/medication-brands/BrandRow.vue'
import AddBrandModal from '~/classic/components/medication-brands/AddBrandModal.vue'

definePageMeta({ layout: 'classic' })

const brandsQuery = useQuery(saBaiAPIEndpointsMedicationBrandsListGetEndpointQueryOptions(apiConfig))
// the brands list only has the ingredient id, so the name and unit come from the ingredients list
const ingredientsQuery = useQuery(
  saBaiAPIEndpointsMedicationIngredientsListGetEndpointQueryOptions(apiConfig),
)

const brands = brandsQuery.data
const ingredients = ingredientsQuery.data
const isLoading = computed(() => brandsQuery.isLoading.value || ingredientsQuery.isLoading.value)
const isError = computed(() => brandsQuery.isError.value || ingredientsQuery.isError.value)

const rows = computed(() =>
  (brands.value ?? []).map((brand) => {
    const ingredient = ingredients.value?.find((item) => item.id === brand.activeIngredientId)
    return {
      ...brand,
      activeIngredientName: ingredient?.name ?? '',
      unitOfMeasurement: ingredient?.unitOfMeasurement ?? '',
    }
  }),
)
</script>

<template>
  <div class="min-h-screen flex-1 p-8">
    <PageHeader
      :breadcrumbs="[
        { label: 'Home', href: paths.home() },
        { label: 'Medication Stock', href: paths.medicationStock() },
        { label: 'Medication Brands' },
      ]"
      title="Medication Brands"
      description="Manage medication brands."
    >
      <template #actions><AddBrandModal /></template>
    </PageHeader>
    <h1 v-if="isError" class="text-red-500">An error has occurred!</h1>
    <LoadingSpinner v-else-if="isLoading" message="Loading brands..." className="p-12" />
    <div v-else-if="!brands || brands.length === 0" class="p-12 text-center text-slate-500">
      No medication brands found. Seed the database or add a new record.
    </div>
    <div v-else class="overflow-x-auto">
      <table class="min-w-full divide-y divide-slate-200">
        <TableHeader
          :headers="[
            'Brand ID',
            'Brand Name',
            'Active Ingredient Name',
            'Unit of Measurement',
            'Remarks',
            'Actions',
          ]"
        />
        <tbody class="bg-white divide-y divide-slate-200">
          <BrandRow v-for="brand in rows" :key="brand.id" v-bind="brand" />
        </tbody>
      </table>
    </div>
  </div>
</template>
