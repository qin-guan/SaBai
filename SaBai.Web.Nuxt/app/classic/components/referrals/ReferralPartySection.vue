<script lang="ts">
import type { SaBaiAPIEndpointsReferralsGetResponse } from '@sabai/sdk/types'

export type ReferralParty = Pick<
  SaBaiAPIEndpointsReferralsGetResponse,
  | 'id'
  | 'memberOnRunId'
  | 'presentAtReferralParty'
  | 'referralPartyResults'
  | 'followUp'
  | 'doctorsUpdated'
>
</script>

<script setup lang="ts">
import { FormProvider, useForm } from '~/classic/lib/form'
import toast from '~/classic/lib/toast'
import { useMutation, useQueryClient } from '@tanstack/vue-query'
import {
  saBaiAPIEndpointsReferralsGetEndpointQueryKey,
  saBaiAPIEndpointsReferralsListGetEndpointQueryKey,
  saBaiAPIEndpointsReferralsUpdatePartyPatchEndpointMutationOptions,
} from '#classic/sdk-hooks'
import RHFDropdown from '~/classic/components/interactive/RHF/RHFDropdown.vue'
import RHFTextArea from '~/classic/components/interactive/RHF/RHFTextArea.vue'
import Button from '~/classic/components/interactive/Button/Button.vue'
import FormCheckbox from '~/classic/components/referrals/FormCheckbox.vue'
import { usePnMemberOptions } from '~/classic/components/referrals/referralFormOptions'
import { apiConfig } from '~/classic/lib/api/config'
import { getApiErrorMessage } from '~/classic/lib/api/errors'
import { type PartyFormValues, partyPayload } from '~/classic/lib/utils/referralParty'

/**
 * Referral party section of the referral details accordion: who from PN was
 * on the run, whether the patient turned up, the party results, and the
 * follow-up checks. Saves only the party fields.
 */
const props = defineProps<{ referral: ReferralParty }>()

const pnMemberOptions = usePnMemberOptions(() => props.referral.memberOnRunId)

const queryClient = useQueryClient()
const { mutate: updateParty, isPending } = useMutation({
  ...saBaiAPIEndpointsReferralsUpdatePartyPatchEndpointMutationOptions(
    apiConfig,
  ),
  onSuccess: async () => {
    await Promise.all([
      queryClient.invalidateQueries({
        queryKey: saBaiAPIEndpointsReferralsGetEndpointQueryKey({
          path: { id: props.referral.id },
        }),
      }),
      queryClient.invalidateQueries({
        queryKey: saBaiAPIEndpointsReferralsListGetEndpointQueryKey(),
      }),
    ])
    toast.success('Referral party details saved')
  },
  onError: (error) =>
    toast.error(
      getApiErrorMessage(error, 'Failed to save referral party details'),
    ),
})

const methods = useForm<PartyFormValues>({
  defaultValues: {
    memberOnRunId: props.referral.memberOnRunId ?? '',
    presentAtReferralParty: props.referral.presentAtReferralParty,
    referralPartyResults: props.referral.referralPartyResults ?? '',
    followUp: props.referral.followUp,
    doctorsUpdated: props.referral.doctorsUpdated,
  },
})

const onSubmit = (data: PartyFormValues) => {
  updateParty({
    path: { id: props.referral.id },
    body: partyPayload(data),
  })
}
</script>

<template>
  <FormProvider v-bind="methods">
    <form
      class="space-y-2 pt-6"
      novalidate
      @submit="methods.handleSubmit(onSubmit)($event)"
    >
      <div class="grid grid-cols-1 gap-x-6 gap-y-4 sm:grid-cols-2">
        <RHFDropdown
          name="memberOnRunId"
          label="PN member on run"
          :dropdownOptions="pnMemberOptions"
          placeholder="Select a PN member"
        />
        <div class="flex items-end pb-2">
          <FormCheckbox
            name="presentAtReferralParty"
            label="Present at referral party"
          />
        </div>
      </div>

      <div class="pt-2">
        <RHFTextArea
          name="referralPartyResults"
          label="Referral party results"
          :rows="4"
          placeholder="Type the results from the referral party..."
        />
      </div>

      <div class="flex flex-col gap-3 sm:flex-row sm:gap-8">
        <FormCheckbox name="followUp" label="Follow up" />
        <FormCheckbox name="doctorsUpdated" label="Doctors updated" />
      </div>

      <div class="flex justify-end pt-2">
        <div class="w-full sm:w-44">
          <Button
            type="submit"
            title="Save"
            colour="emerald"
            variant="filled"
            :loading="isPending"
          />
        </div>
      </div>
    </form>
  </FormProvider>
</template>
