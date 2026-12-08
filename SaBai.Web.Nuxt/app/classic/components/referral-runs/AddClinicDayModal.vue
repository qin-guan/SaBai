<script lang="ts">
import { DEFAULT_REFERRAL_RUN_TIMES } from '~/classic/lib/constants/referralRunTimes'
import { formatRunTime } from '~/classic/lib/utils/referralRun'

const DEFAULT_TIMES_TEXT = DEFAULT_REFERRAL_RUN_TIMES.map(formatRunTime).join(' and ')
</script>

<script setup lang="ts">
import { createTextVNode, ref, type FunctionalComponent } from 'vue'
import { FormProvider, useForm, zodResolver, type SubmitHandler } from '~/classic/lib/form'
import { useMutation, useQueryClient } from '@tanstack/vue-query'
import toast from '~/classic/lib/toast'
import {
  saBaiAPIEndpointsReferralRunsCreateDayPostEndpointMutationOptions,
  saBaiAPIEndpointsReferralRunsListGetEndpointQueryKey,
} from '#classic/sdk-hooks'
import Modal from '~/classic/components/interactive/Modal.vue'
import ModalToast from '~/classic/components/interactive/ModalToast.vue'
import RHFInput from '~/classic/components/interactive/RHF/RHFInput.vue'
import Button from '~/classic/components/interactive/Button/Button.vue'
import { apiConfig } from '~/classic/lib/api/config'
import { getApiErrorMessage } from '~/classic/lib/api/errors'
import { todayIso } from '~/classic/lib/utils/date'
import { clinicDayFormSchema, type ClinicDayFormFields } from '~/classic/lib/validation/referralRuns'

// Renders each part as its own text node, as React does for `text {value}`.
const Texts: FunctionalComponent<{ parts: (string | number | null | undefined)[] }> = (props) =>
  props.parts.filter((part) => part != null && part !== '').map((part) => createTextVNode(String(part)))
Texts.props = ['parts']

/** Adds a clinic day: picks a date and creates a run at each default time on it. */
const modalIsOpen = ref(false)

const form = useForm<ClinicDayFormFields>({
  resolver: zodResolver(clinicDayFormSchema),
  defaultValues: { date: '' },
})
const queryClient = useQueryClient()

const closeModal = () => {
  form.reset()
  modalIsOpen.value = false
}

const createDay = useMutation({
  ...saBaiAPIEndpointsReferralRunsCreateDayPostEndpointMutationOptions(apiConfig),
  onSuccess: () => {
    toast.success('Clinic day added!')
    queryClient.invalidateQueries({
      queryKey: saBaiAPIEndpointsReferralRunsListGetEndpointQueryKey(),
    })
    closeModal()
  },
  // 409 when the day already has every run.
  onError: (err) =>
    toast.error(getApiErrorMessage(err, 'Unable to add clinic day.'), {
      toasterId: 'modal',
    }),
})
const { isPending } = createDay

const handleSubmit: SubmitHandler<ClinicDayFormFields> = (data) =>
  createDay.mutate({ body: { date: data.date } })

const onFormSubmit = (e: Event) => {
  e.preventDefault()
  form.handleSubmit(handleSubmit)(e)
}
</script>

<template>
  <Modal v-if="modalIsOpen" title="Add Clinic Day" :onClose="closeModal">
    <ModalToast />
    <FormProvider v-bind="form">
      <form novalidate @submit="onFormSubmit">
        <p class="mb-4 text-sm text-slate-600">
          <Texts
            :parts="[
              'Creates a run at ',
              DEFAULT_TIMES_TEXT,
              ' on this day. You can edit each run afterwards.',
            ]"
          />
        </p>
        <!-- min only greys out past days in the picker; the schema still
             rejects one that is typed in -->
        <RHFInput name="date" label="Date" type="date" :min="todayIso()" isRequired />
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

  <Button colour="indigo" :onClick="() => (modalIsOpen = true)" title="Add Clinic Day" />
</template>
