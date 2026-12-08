<script setup lang="ts">
import { ref } from 'vue'
import { useMutation, useQueryClient } from '@tanstack/vue-query'
import { FormProvider, useForm, type SubmitHandler } from '~/classic/lib/form'
import toast from '~/classic/lib/toast'
import Modal from '~/classic/components/interactive/Modal.vue'
import RHFInput from '~/classic/components/interactive/RHF/RHFInput.vue'
import Button from '~/classic/components/interactive/Button/Button.vue'
import {
  saBaiAPIEndpointsMedicationIngredientsCreatePostEndpointMutationOptions,
  saBaiAPIEndpointsMedicationIngredientsListGetEndpointQueryKey,
} from '#classic/sdk-hooks'
import { apiConfig } from '~/classic/lib/api/config'
import { getApiErrorMessage } from '~/classic/lib/api/errors'
import { positiveNumberOptions } from '~/classic/lib/utils/medication'
import type { AddFormFields } from './types'
import ModalToast from '~/classic/components/interactive/ModalToast.vue'

const modalIsOpen = ref<boolean>(false)

const form = useForm<AddFormFields>()

const queryClient = useQueryClient()

const createMutation = useMutation({
  ...saBaiAPIEndpointsMedicationIngredientsCreatePostEndpointMutationOptions(apiConfig),
  onSuccess: () => {
    toast.success('Successfully created!')
    queryClient.invalidateQueries({
      queryKey: saBaiAPIEndpointsMedicationIngredientsListGetEndpointQueryKey(),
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

const handleSubmit: SubmitHandler<AddFormFields> = async (data) => {
  createMutation.mutate({
    body: {
      name: data.name,
      unitOfMeasurement: data.unitOfMeasurement,
      fallBelow: data.fallBelow,
      remarks: data.remarks,
    },
  })
}

function onFormSubmit(e: Event) {
  e.preventDefault()
  form.handleSubmit(handleSubmit)(e)
}
</script>

<template>
  <Modal v-if="modalIsOpen" :onClose="() => (modalIsOpen = false)">
    <h2 class="text-xl font-bold tracking-tight text-slate-900 mb-4">
      Add New Active Ingredient
    </h2>
    <ModalToast />
    <FormProvider v-bind="form">
      <form @submit="onFormSubmit">
        <RHFInput name="name" label="Name" type="text" />
        <RHFInput name="unitOfMeasurement" label="Unit of Measurement" type="text" />
        <RHFInput
          name="fallBelow"
          label="Fall below"
          type="number"
          :registerOptions="positiveNumberOptions"
        />
        <RHFInput name="remarks" label="Remarks" type="text" />
        <div class="flex flex-row gap-2">
          <Button
            colour="emerald"
            type="submit"
            className="w-full"
            :title="form.formState.isSubmitting ? 'Saving...' : 'Save'"
            :disabled="form.formState.isSubmitting"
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

  <Button colour="indigo" :onClick="() => (modalIsOpen = true)" title="Add Active Ingredient" />
</template>
