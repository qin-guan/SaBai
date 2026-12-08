<script setup lang="ts">
import { ref } from 'vue'
import { FormProvider, useForm, zodResolver, type SubmitHandler } from '~/classic/lib/form'
import { useMutation, useQueryClient } from '@tanstack/vue-query'
import toast from '~/classic/lib/toast'
import {
  saBaiAPIEndpointsReferralRunsCreatePostEndpointMutationOptions,
  saBaiAPIEndpointsReferralRunsListGetEndpointQueryKey,
} from '#classic/sdk-hooks'
import Modal from '~/classic/components/interactive/Modal.vue'
import ModalToast from '~/classic/components/interactive/ModalToast.vue'
import RHFInput from '~/classic/components/interactive/RHF/RHFInput.vue'
import Button from '~/classic/components/interactive/Button/Button.vue'
import { apiConfig } from '~/classic/lib/api/config'
import { getApiErrorMessage } from '~/classic/lib/api/errors'
import { todayIso } from '~/classic/lib/utils/date'
import { toApiTime } from '~/classic/lib/utils/referralRun'
import { newRunFormSchema, type NewRunFormFields } from '~/classic/lib/validation/referralRuns'

const DEFAULT_VALUES: NewRunFormFields = {
  date: '',
  time: '',
  isAcceptingNewReferrals: true,
}

/** Adds a single run at a date and time of the clinic's choosing. */
const modalIsOpen = ref(false)

const form = useForm<NewRunFormFields>({
  resolver: zodResolver(newRunFormSchema),
  defaultValues: DEFAULT_VALUES,
})
const queryClient = useQueryClient()

const closeModal = () => {
  form.reset()
  modalIsOpen.value = false
}

const createRun = useMutation({
  ...saBaiAPIEndpointsReferralRunsCreatePostEndpointMutationOptions(apiConfig),
  onSuccess: () => {
    toast.success('Run added!')
    queryClient.invalidateQueries({
      queryKey: saBaiAPIEndpointsReferralRunsListGetEndpointQueryKey(),
    })
    closeModal()
  },
  // 409 when a run already exists at this date and time.
  onError: (err) =>
    toast.error(getApiErrorMessage(err, 'Unable to add run.'), {
      toasterId: 'modal',
    }),
})
const { isPending } = createRun

const handleSubmit: SubmitHandler<NewRunFormFields> = (data) =>
  createRun.mutate({
    body: {
      date: data.date,
      time: toApiTime(data.time),
      isAcceptingNewReferrals: data.isAcceptingNewReferrals,
    },
  })

const onFormSubmit = (e: Event) => {
  e.preventDefault()
  form.handleSubmit(handleSubmit)(e)
}
</script>

<template>
  <Modal v-if="modalIsOpen" title="Add Run" :onClose="closeModal">
    <ModalToast />
    <FormProvider v-bind="form">
      <form novalidate @submit="onFormSubmit">
        <RHFInput name="date" label="Date" type="date" :min="todayIso()" isRequired />
        <RHFInput name="time" label="Time" type="time" isRequired />
        <RHFInput name="isAcceptingNewReferrals" label="Accepting new referrals?" type="checkbox" />
        <div class="mt-4 flex flex-row gap-2">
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

  <Button
    colour="emerald"
    variant="outline"
    :onClick="() => (modalIsOpen = true)"
    title="Add Run"
  />
</template>
