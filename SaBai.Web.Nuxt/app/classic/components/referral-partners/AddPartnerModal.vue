<script setup lang="ts">
import { ref } from 'vue'
import { FormProvider, useForm, zodResolver, type SubmitHandler } from '~/classic/lib/form'
import { useMutation, useQueryClient } from '@tanstack/vue-query'
import toast from '~/classic/lib/toast'
import Modal from '~/classic/components/interactive/Modal.vue'
import ModalToast from '~/classic/components/interactive/ModalToast.vue'
import RHFInput from '~/classic/components/interactive/RHF/RHFInput.vue'
import Button from '~/classic/components/interactive/Button/Button.vue'
import {
  saBaiAPIEndpointsReferralPartnersCreatePostEndpointMutationOptions,
  saBaiAPIEndpointsReferralPartnersListGetEndpointQueryKey,
} from '#classic/sdk-hooks'
import { apiConfig } from '~/classic/lib/api/config'
import { getApiErrorMessage } from '~/classic/lib/api/errors'
import { partnerFormSchema, REMARKS_MAX_LENGTH } from '~/classic/lib/validation/referralPartners'
import type { AddFormFields } from './types'

const DEFAULT_VALUES: AddFormFields = {
  name: '',
  remarks: '',
  isActive: true,
}

const modalIsOpen = ref<boolean>(false)

const form = useForm<AddFormFields>({
  resolver: zodResolver(partnerFormSchema),
  defaultValues: DEFAULT_VALUES,
})

const queryClient = useQueryClient()

const closeModal = () => {
  form.reset()
  modalIsOpen.value = false
}

const createMutation = useMutation({
  ...saBaiAPIEndpointsReferralPartnersCreatePostEndpointMutationOptions(apiConfig),
  onSuccess: () => {
    toast.success('Successfully created!')
    queryClient.invalidateQueries({
      queryKey: saBaiAPIEndpointsReferralPartnersListGetEndpointQueryKey(),
    })
    closeModal()
  },
  onError: (err) => {
    console.error(err)
    toast.error(getApiErrorMessage(err, 'An error has occurred.'), {
      toasterId: 'modal',
    })
  },
})
const { isPending } = createMutation

const handleSubmit: SubmitHandler<AddFormFields> = async (data) => {
  createMutation.mutate({
    body: {
      name: data.name,
      // blank remarks are stored as null
      remarks: data.remarks || null,
      isActive: data.isActive,
    },
  })
}

const onFormSubmit = (e: Event) => {
  e.preventDefault()
  form.handleSubmit(handleSubmit)(e)
}
</script>

<template>
  <Modal v-if="modalIsOpen" title="Add New Referral Partner" :onClose="closeModal">
    <ModalToast />
    <FormProvider v-bind="form">
      <form @submit="onFormSubmit">
        <RHFInput name="name" label="Name" type="text" isRequired />
        <RHFInput name="remarks" label="Remarks" type="text" :maxlength="REMARKS_MAX_LENGTH" />
        <RHFInput name="isActive" label="Is Active?" type="checkbox" />
        <div class="flex flex-row gap-2">
          <Button
            colour="emerald"
            type="submit"
            className="w-full"
            :title="isPending ? 'Saving...' : 'Save'"
            :disabled="isPending"
          />
          <Button colour="red" title="Cancel" className="w-full" :onClick="closeModal" />
        </div>
      </form>
    </FormProvider>
  </Modal>

  <Button colour="indigo" :onClick="() => (modalIsOpen = true)" title="Add Referral Partner" />
</template>
