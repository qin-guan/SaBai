<script setup lang="ts">
import { useQuery } from '@tanstack/vue-query'
import { saBaiAPIEndpointsMedicationIngredientsListGetEndpointQueryOptions } from '#classic/sdk-hooks'
import { apiConfig } from '~/classic/lib/api/config'
import { paths } from '~/classic/utils/paths'
import PageHeader from '~/classic/components/PageHeader.vue'
import LoadingSpinner from '~/classic/components/LoadingSpinner.vue'
import TableHeader from '~/classic/components/TableHeader.vue'
import AddIngredientModal from '~/classic/components/medication-active-ingredients/AddIngredientModal.vue'
import IngredientRow from '~/classic/components/medication-active-ingredients/IngredientRow.vue'

definePageMeta({ layout: 'classic' })

const {
  data: ingredients,
  isLoading,
  isError,
} = useQuery(saBaiAPIEndpointsMedicationIngredientsListGetEndpointQueryOptions(apiConfig))
</script>

<template>
  <div class="min-h-screen flex-1 p-8">
    <PageHeader
      :breadcrumbs="[
        { label: 'Home', href: paths.home() },
        { label: 'Medication Stock', href: paths.medicationStock() },
        { label: 'Medication Active Ingredients' },
      ]"
      title="Medication Active Ingredient"
      description="Manage medication active ingredients."
    >
      <template #actions><AddIngredientModal /></template>
    </PageHeader>
    <h1 v-if="isError" class="text-red-500">An error has occurred!</h1>
    <LoadingSpinner
      v-else-if="isLoading"
      message="Loading active ingredients..."
      className="p-12"
    />
    <div v-else-if="!ingredients || ingredients.length === 0" class="p-12 text-center text-slate-500">
      No active ingredient found. Seed the database or add a new record.
    </div>
    <div v-else class="overflow-x-auto">
      <table class="min-w-full divide-y divide-slate-200">
        <TableHeader
          :headers="[
            'Active Ingredient ID',
            'Active Ingredient Name',
            'Unit of Measurement',
            'Fall Below',
            'Remarks',
            'Actions',
          ]"
        />
        <tbody class="bg-white divide-y divide-slate-200">
          <IngredientRow v-for="ingredient in ingredients" :key="ingredient.id" v-bind="ingredient" />
        </tbody>
      </table>
    </div>
  </div>
</template>
