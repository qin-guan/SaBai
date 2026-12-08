<script setup lang="ts">
import Modal from '~/classic/components/interactive/Modal.vue'
import { useQuery } from '@tanstack/vue-query'
import { saBaiAPIEndpointsMedicationStockByIngredientGetEndpointQueryOptions } from '#classic/sdk-hooks'
import { FormProvider, useForm, type SubmitHandler } from '~/classic/lib/form'
import LoadingSpinner from '~/classic/components/LoadingSpinner.vue'
import { TextNodes } from '~/classic/components/scanFace/textNodes'
import RHFDropdown from '~/classic/components/interactive/RHF/RHFDropdown.vue'
import RHFInput from '~/classic/components/interactive/RHF/RHFInput.vue'
import Button from '~/classic/components/interactive/Button/Button.vue'
import { apiConfig } from '~/classic/lib/api/config'
import { ingredientOptions, remainingFor } from '~/classic/lib/utils/ordering'
import type { OrderFormValue } from '~/classic/types/consults'

type OrderModalFields = {
  activeIngredientId: string
  quantity: number
  dosageInstructions: string
}

/**
 * Stages a medication order for the consult being written: an active
 * ingredient (the server picks the batches when the consult is saved), a
 * quantity up to what is available and dosage instructions. Ingredients with
 * nothing left are listed but cannot be chosen.
 */
const props = defineProps<{
  setOrderModalIsOpen: (value: boolean) => void
  onSave: (order: OrderFormValue) => void
  stagedOrders: OrderFormValue[]
  drugAllergy: string
}>()

const { data, isLoading, isError } = useQuery(
  saBaiAPIEndpointsMedicationStockByIngredientGetEndpointQueryOptions(apiConfig),
)

const form = useForm<OrderModalFields>({
  defaultValues: {
    activeIngredientId: '',
    quantity: undefined,
    dosageInstructions: '',
  },
})

const handleSubmit: SubmitHandler<OrderModalFields> = (values) => {
  const selected = data.value?.find(
    (ingredient) => ingredient.ingredientId === values.activeIngredientId,
  )
  if (!selected) return

  const available = remainingFor(selected, props.stagedOrders)

  // A soft check only; the server enforces stock when the order is placed.
  if (values.quantity > available) {
    form.setError('quantity', {
      message:
        available === 0
          ? `${selected.ingredientName} is out of stock.`
          : `Only ${available} ${selected.unitOfMeasurement} available.`,
    })
    return
  }

  props.onSave({
    activeIngredientId: values.activeIngredientId,
    activeIngredientName: selected.ingredientName,
    unitOfMeasurement: selected.unitOfMeasurement,
    quantity: values.quantity,
    dosageInstructions: values.dosageInstructions.trim(),
  })
  props.setOrderModalIsOpen(false)
}

const quantityRegisterOptions = {
  valueAsNumber: true,
  min: {
    value: 1,
    message: 'Please input only positive values.',
  },
  validate: (value: number) =>
    Number.isInteger(value) || 'Please input a whole number.',
}

const dosageRegisterOptions = {
  // `required` accepts whitespace, which the server rejects after trimming
  validate: (value: string) =>
    value.trim() !== '' || 'Missing Dosage Instructions!',
}
</script>

<template>
  <Modal :on-close="() => setOrderModalIsOpen(false)">
    <h2 class="text-xl font-bold mb-4">Add Order</h2>
    <div class="mb-4 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-700">
      <span class="font-semibold">Drug Allergies:</span><TextNodes :parts="[' ', drugAllergy.trim() || 'Not recorded']" />
    </div>
    <p v-if="isError" class="text-red-500">
      An error has occurred while loading medicine.
    </p>
    <LoadingSpinner v-if="isLoading" message="Loading medicine..." className="p-6" />
    <FormProvider v-if="!isLoading && !isError" v-bind="form">
      <form @submit="form.handleSubmit(handleSubmit)($event)">
        <RHFDropdown
          name="activeIngredientId"
          label="Medicine"
          :dropdownOptions="ingredientOptions(data ?? [], stagedOrders)"
          className="mb-4"
          :isRequired="true"
        />
        <RHFInput
          name="quantity"
          label="Quantity to Order"
          className="mb-4"
          type="number"
          :isRequired="true"
          :registerOptions="quantityRegisterOptions"
        />
        <RHFInput
          name="dosageInstructions"
          label="Dosage Instructions"
          type="text"
          :isRequired="true"
          :registerOptions="dosageRegisterOptions"
          className="mb-4"
        />
        <Button colour="emerald" title="Save Order" type="submit" />
      </form>
    </FormProvider>
  </Modal>
</template>
