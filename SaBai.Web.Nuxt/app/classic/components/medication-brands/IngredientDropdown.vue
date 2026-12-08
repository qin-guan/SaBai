<script setup lang="ts">
import RHFDropdown from '~/classic/components/interactive/RHF/RHFDropdown.vue'

type IngredientDropdownProps = {
  ingredients?: { id: string; name: string }[]
  isLoading: boolean
  isError: boolean
  label?: string
  isRequired?: boolean
}

withDefaults(defineProps<IngredientDropdownProps>(), {
  ingredients: undefined,
  label: '',
  isRequired: false,
})
</script>

<template>
  <span v-if="isLoading" class="text-sm">Loading active ingredients...</span>
  <span v-else-if="isError" class="text-sm text-red-500">
    Unable to load active ingredients.
  </span>
  <span v-else-if="!ingredients?.length" class="text-sm">No active ingredients available.</span>
  <RHFDropdown
    v-else
    name="activeIngredientId"
    :label="label"
    :isRequired="isRequired"
    :dropdownOptions="
      ingredients.map((ingredient) => ({
        value: ingredient.id,
        label: ingredient.name,
      }))
    "
  />
</template>
