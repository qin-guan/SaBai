<script setup lang="ts">
import { ref } from 'vue'
import { useMutation, useQuery, useQueryClient } from '@tanstack/vue-query'
import { FormProvider, useForm, zodResolver, type SubmitHandler } from '~/classic/lib/form'
import toast from '~/classic/lib/toast'
import Modal from '~/classic/components/interactive/Modal.vue'
import ModalToast from '~/classic/components/interactive/ModalToast.vue'
import RHFInput from '~/classic/components/interactive/RHF/RHFInput.vue'
import Button from '~/classic/components/interactive/Button/Button.vue'
import {
  saBaiAPIEndpointsMedicationBrandsCreatePostEndpointMutationOptions,
  saBaiAPIEndpointsMedicationBrandsListGetEndpointQueryKey,
  saBaiAPIEndpointsMedicationIngredientsListGetEndpointQueryOptions,
} from '#classic/sdk-hooks'
import { apiConfig } from '~/classic/lib/api/config'
import { getApiErrorMessage } from '~/classic/lib/api/errors'
import { brandFormSchema } from '~/classic/lib/validation/medicationBrands'
import type { AddFormFields } from './types'
import IngredientDropdown from './IngredientDropdown.vue'

const modalIsOpen = ref<boolean>(false)

const form = useForm<AddFormFields>({
  resolver: zodResolver(brandFormSchema),
})

const queryClient = useQueryClient()

const {
  data: ingredients,
  isLoading,
  isError,
} = useQuery({
  ...saBaiAPIEndpointsMedicationIngredientsListGetEndpointQueryOptions(apiConfig),
  enabled: modalIsOpen,
})

const createMutation = useMutation({
  ...saBaiAPIEndpointsMedicationBrandsCreatePostEndpointMutationOptions(apiConfig),
  onSuccess: () => {
    toast.success('Successfully created!')
    queryClient.invalidateQueries({
      queryKey: saBaiAPIEndpointsMedicationBrandsListGetEndpointQueryKey(),
    })
    form.reset()
    modalIsOpen.value = false
  },
  onError: (err) => {
    console.error(err)
    toast.error(getApiErrorMessage(err, 'An error has occurred.'), {
      toasterId: 'modal',
    })
  },
})
const createIsPending = createMutation.isPending

const handleSubmit: SubmitHandler<AddFormFields> = async (data) => {
  createMutation.mutate({
    body: {
      name: data.name,
      activeIngredientId: data.activeIngredientId,
      // the API requires remarks, so a blank value is sent as an empty string
      remarks: data.remarks ?? '',
    },
  })
}
</script>

<template>
  <Modal v-if="modalIsOpen" title="Add New Brand" :onClose="() => (modalIsOpen = false)">
    <ModalToast />
    <FormProvider v-bind="form">
      <form @submit="form.handleSubmit(handleSubmit)($event)">
        <RHFInput name="name" label="Name" type="text" />

        <IngredientDropdown
          :ingredients="ingredients"
          :isLoading="isLoading"
          :isError="isError"
          label="Active Ingredient"
          :isRequired="true"
        />

        <RHFInput name="remarks" label="Remarks" type="text" />

        <div class="mt-4 flex flex-row gap-2">
          <Button
            colour="emerald"
            type="submit"
            className="w-full"
            :title="createIsPending ? 'Saving...' : 'Save'"
            :disabled="createIsPending || isLoading || isError || !ingredients?.length"
          />
          <Button
            colour="red"
            title="Cancel"
            className="w-full"
            :onClick="
              () => {
                form.reset()
                modalIsOpen = false
              }
            "
          />
        </div>
      </form>
    </FormProvider>
  </Modal>

  <Button colour="indigo" :onClick="() => (modalIsOpen = true)" title="Add Brand" />
</template>
