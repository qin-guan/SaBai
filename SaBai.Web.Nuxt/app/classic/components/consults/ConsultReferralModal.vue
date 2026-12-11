<script setup lang="ts">
import { useMutation, useQueryClient } from '@tanstack/vue-query'
import {
  saBaiAPIEndpointsConsultsListByVisitGetEndpointQueryKey,
  saBaiAPIEndpointsReferralRunsListGetEndpointQueryKey,
  saBaiAPIEndpointsReferralsCreatePostEndpointMutationOptions,
  saBaiAPIEndpointsReferralsListByConsultGetEndpointQueryKey,
  saBaiAPIEndpointsReferralsListGetEndpointQueryKey,
} from '#classic/sdk-hooks'
import { FormProvider, useForm } from '~/classic/lib/form'
import toast from '~/classic/lib/toast'
import Modal from '~/classic/components/interactive/Modal.vue'
import Button from '~/classic/components/interactive/Button/Button.vue'
import RHFDropdown from '~/classic/components/interactive/RHF/RHFDropdown.vue'
import RHFInput from '~/classic/components/interactive/RHF/RHFInput.vue'
import RHFTextArea from '~/classic/components/interactive/RHF/RHFTextArea.vue'
import ReferralRunField from '~/classic/components/referrals/ReferralRunField.vue'
import { apiConfig } from '~/classic/lib/api/config'
import { getApiErrorMessage } from '~/classic/lib/api/errors'
import {
  REFERRAL_SUMMARY_MAX_LENGTH,
  REFERRAL_TYPE_OPTIONS,
} from '~/classic/lib/constants/referralCategories'
import {
  toCreateReferralBody,
  type ConsultDto,
  type ConsultReferralValues,
} from '~/classic/lib/mappers/consult.mapper'
import { NO_RUN } from '~/classic/lib/utils/referralRun'
import { formatVisitDate } from '~/classic/lib/utils/visit'

type ReferralFields = Required<ConsultReferralValues>

/**
 * Starts a referral from a consult that is already saved: the same type,
 * summary, notes and bus run the consult form asks for. A consult saved as not
 * referred is marked as referred by it (the server does this).
 */
const props = defineProps<{
  consult: ConsultDto
  onClose: () => void
}>()

const form = useForm<ReferralFields>({
  defaultValues: {
    referredFor: '',
    referralSummary: '',
    referralNotes: '',
    referralRunId: NO_RUN,
  },
})
const queryClient = useQueryClient()
const createReferral = useMutation(
  saBaiAPIEndpointsReferralsCreatePostEndpointMutationOptions(apiConfig),
)

const onSubmit = async (values: ReferralFields) => {
  const body = toCreateReferralBody(values, props.consult.id)
  if (!body) return
  try {
    await createReferral.mutateAsync({ body })
  } catch (error) {
    toast.error(
      getApiErrorMessage(error, 'The referral could not be created.'),
    )
    return
  }
  for (const queryKey of [
    saBaiAPIEndpointsReferralsListGetEndpointQueryKey(),
    saBaiAPIEndpointsReferralRunsListGetEndpointQueryKey(),
    saBaiAPIEndpointsReferralsListByConsultGetEndpointQueryKey({
      path: { consultId: props.consult.id },
    }),
    // The consult itself is marked as referred when it was not.
    saBaiAPIEndpointsConsultsListByVisitGetEndpointQueryKey({
      path: { visitId: props.consult.visitId },
    }),
  ]) {
    queryClient.invalidateQueries({ queryKey })
  }
  toast.success('Referral submitted!')
  props.onClose()
}
</script>

<template>
  <Modal title="Add Referral" :onClose="onClose" maxWidthClassName="max-w-lg">
    <p class="mb-4 text-sm text-slate-600">
      For the consult from {{ formatVisitDate(new Date(consult.date)) }}{{ consult.doctorNickname ? ` (Dr. ${consult.doctorNickname})` : '' }}.
    </p>
    <FormProvider v-bind="form">
      <form
        class="space-y-4"
        aria-label="Add referral"
        @submit="form.handleSubmit(onSubmit)($event)"
      >
        <RHFDropdown
          name="referredFor"
          label="Referred for"
          :dropdownOptions="REFERRAL_TYPE_OPTIONS"
          :isRequired="true"
        />
        <RHFInput
          name="referralSummary"
          label="Referral Summary"
          type="text"
          :maxlength="REFERRAL_SUMMARY_MAX_LENGTH"
          placeholder="e.g. Chest X-ray"
        />
        <RHFTextArea
          name="referralNotes"
          label="Referral Notes"
          :rows="3"
          placeholder="Type your referral notes here..."
        />
        <ReferralRunField />
        <Button
          colour="emerald"
          title="Save Referral"
          type="submit"
          :loading="createReferral.isPending.value"
        />
      </form>
    </FormProvider>
  </Modal>
</template>
