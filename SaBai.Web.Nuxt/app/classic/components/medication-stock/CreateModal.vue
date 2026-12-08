<script setup lang="ts">
import { computed } from 'vue'
import { useMutation, useQuery, useQueryClient } from '@tanstack/vue-query'
import {
  saBaiAPIEndpointsMedicationBrandsWithIngredientGetEndpointQueryOptions,
  saBaiAPIEndpointsMedicationStockCreatePostEndpointMutationOptions,
  saBaiAPIEndpointsMedicationStockWithBrandGetEndpointQueryKey,
} from '#classic/sdk-hooks'
import { apiConfig } from '~/classic/lib/api/config'
import { getApiErrorMessage } from '~/classic/lib/api/errors'
import toast from '~/classic/lib/toast'
import {
  useForm,
  FormProvider,
  type SubmitHandler,
} from '~/classic/lib/form'
import Modal from '~/classic/components/interactive/Modal.vue'
import RHFInput from '~/classic/components/interactive/RHF/RHFInput.vue'
import RHFDropdown from '~/classic/components/interactive/RHF/RHFDropdown.vue'
import LoadingSpinner from '~/classic/components/LoadingSpinner.vue'
import {
  stockStatusDropdown,
  type CreateFormFields,
} from '~/classic/types/medication-stock'
import Button from '~/classic/components/interactive/Button/Button.vue'
import ModalToast from '~/classic/components/interactive/ModalToast.vue'

const props = defineProps<{
  setModalIsOpen: (value: boolean) => void
}>()

const queryClient = useQueryClient()

const form = useForm<CreateFormFields>()

const {
  data: brandWithActiveIngredientData,
  isLoading: brandWithActiveIngredientIsLoading,
  isError: brandWithActiveIngredientIsError,
} = useQuery(
  saBaiAPIEndpointsMedicationBrandsWithIngredientGetEndpointQueryOptions(
    apiConfig,
  ),
)

const brandOptions = computed(() =>
  brandWithActiveIngredientData.value!.map((elem) => ({
    value: elem.id.toString(),
    label: `${elem.activeIngredientName} (${elem.name})`,
  })),
)

const createMutation = useMutation({
  ...saBaiAPIEndpointsMedicationStockCreatePostEndpointMutationOptions(
    apiConfig,
  ),
  onSuccess: () => {
    toast.success('Successfully created!')
    queryClient.invalidateQueries({
      queryKey: saBaiAPIEndpointsMedicationStockWithBrandGetEndpointQueryKey(),
    })
    form.reset()
    props.setModalIsOpen(false)
  },
  onError: (err) => {
    console.error(err)
    toast.error(getApiErrorMessage(err, 'An error has occurred.'), {
      toasterId: 'modal',
    })
  },
})
const createIsPending = createMutation.isPending

const handleSubmit: SubmitHandler<CreateFormFields> = async (data) => {
  createMutation.mutate({
    body: {
      medicationBrandId: data.medicationBrandId,
      quantity: data.quantity,
      expiry: data.expiry,
      location: data.location,
      stockStatus: data.stockStatus,
      remarks: data.remarks,
    },
  })
}

const onSubmit = (e: Event) => {
  e.preventDefault()
  form.handleSubmit(handleSubmit)(e)
}

const cancel = () => {
  form.reset()
  props.setModalIsOpen(false)
}
</script>

<template>
  <Modal :onClose="() => setModalIsOpen(false)">
    <h2 class="text-xl font-bold tracking-tight text-slate-900 mb-4">
      Add New Stock
    </h2>
    <ModalToast />
    <FormProvider v-bind="form">
      <form @submit="onSubmit">
        <RHFInput
          name="location"
          label="Location"
          type="text"
          className="mb-4"
          isRequired
        />
        <RHFInput
          name="quantity"
          label="Quantity"
          type="number"
          :registerOptions="{
            valueAsNumber: true,
            min: {
              value: 1,
              message: 'Please input only positive values.',
            },
          }"
          className="mb-4"
          isRequired
        />
        <RHFInput
          name="expiry"
          label="Expiry Date"
          type="date"
          className="mb-4"
          isRequired
        />

        <LoadingSpinner
          v-if="brandWithActiveIngredientIsLoading"
          message="Loading brands with active ingredients..."
        />

        <template v-if="brandWithActiveIngredientIsError">An error has occurred while loading the dropdown options for brand + active ingredient. Please refresh the page.</template>

        <RHFDropdown
          v-if="
            !brandWithActiveIngredientIsError &&
            !brandWithActiveIngredientIsLoading
          "
          name="medicationBrandId"
          label="Brand + Active Ingredient"
          :dropdownOptions="brandOptions"
          className="mb-4"
          isRequired
        />

        <RHFDropdown
          name="stockStatus"
          label="Status"
          :dropdownOptions="stockStatusDropdown"
          className="mb-4"
          isRequired
        />
        <RHFInput
          name="remarks"
          label="Remarks"
          type="text"
          className="mb-8"
        />
        <div class="flex flex-row gap-2">
          <Button
            colour="emerald"
            :disabled="createIsPending"
            type="submit"
            :title="createIsPending ? 'Saving...' : 'Save'"
          />
          <Button title="Cancel" colour="red" :onClick="cancel" />
        </div>
      </form>
    </FormProvider>
  </Modal>
</template>
