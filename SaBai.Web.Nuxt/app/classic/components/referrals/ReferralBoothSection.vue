<script setup lang="ts">
import { computed, useId } from 'vue'
import { FormProvider, useForm } from '~/classic/lib/form'
import toast from '~/classic/lib/toast'
import { useMutation, useQuery, useQueryClient } from '@tanstack/vue-query'
import {
  saBaiAPIEndpointsReferralPartnersListGetEndpointQueryOptions,
  saBaiAPIEndpointsReferralsGetEndpointQueryKey,
  saBaiAPIEndpointsReferralsListGetEndpointQueryKey,
  saBaiAPIEndpointsReferralsUpdateBoothPatchEndpointMutationOptions,
} from '#classic/sdk-hooks'
import type { DropdownOption } from '~/classic/components/interactive/RHF/types'
import RHFDropdown from '~/classic/components/interactive/RHF/RHFDropdown.vue'
import RHFTextArea from '~/classic/components/interactive/RHF/RHFTextArea.vue'
import Button from '~/classic/components/interactive/Button/Button.vue'
import Tooltip from '~/classic/components/interactive/Tooltip.vue'
import FormCheckbox from '~/classic/components/referrals/FormCheckbox.vue'
import {
  NOT_SELECTED,
  usePnMemberOptions,
} from '~/classic/components/referrals/referralFormOptions'
import {
  REFERRAL_SERVICE_CLASSES,
  REFERRAL_SERVICE_CLASS_LABELS,
} from '~/classic/lib/constants/referralServiceClasses'
import { apiConfig } from '~/classic/lib/api/config'
import { getApiErrorMessage } from '~/classic/lib/api/errors'
import {
  type BoothFormValues,
  boothPayload,
  isAdultAt,
} from '~/classic/lib/utils/referralBooth'
import {
  GUARDIANS_NOT_APPLICABLE_TOOLTIP,
  type ReferralBooth,
} from './referralBoothSection'

/**
 * Referral booth section of the referral details accordion: where the patient
 * is referred to and what for, who at the booth is in charge, and notes taken
 * at the booth. Saves only the booth fields.
 *
 * Guardians contacted is a checkbox for minors. For adults (age on the day of
 * the referral) it is disabled and saved as NotApplicable.
 */
const props = defineProps<{ referral: ReferralBooth }>()

const guardiansTooltipId = useId()
const isAdult = computed(() =>
  isAdultAt(props.referral.patientDateOfBirth, props.referral.createdAt),
)

const { data: partners } = useQuery(
  saBaiAPIEndpointsReferralPartnersListGetEndpointQueryOptions(apiConfig),
)
const pnMemberOptions = usePnMemberOptions(() => props.referral.memberInChargeId)

const queryClient = useQueryClient()
const { mutate: updateBooth, isPending } = useMutation({
  ...saBaiAPIEndpointsReferralsUpdateBoothPatchEndpointMutationOptions(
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
    toast.success('Referral booth details saved')
  },
  onError: (error) =>
    toast.error(
      getApiErrorMessage(error, 'Failed to save referral booth details'),
    ),
})

const methods = useForm<BoothFormValues>({
  defaultValues: {
    referredToId: props.referral.referredToId ?? '',
    classOfService: props.referral.classOfService ?? '',
    memberInChargeId: props.referral.memberInChargeId ?? '',
    guardiansContacted: props.referral.guardiansContacted === 'Yes',
    descriptionOfService: props.referral.descriptionOfService ?? '',
    patientSummaryFromScreening: props.referral.patientSummaryFromScreening ?? '',
    remarksAtBooth: props.referral.remarksAtBooth ?? '',
  },
})

// Only active partners can be picked, but keep the one already saved on this
// referral so it still shows if it has since been deactivated.
const partnerOptions = computed<DropdownOption[]>(() => [
  NOT_SELECTED,
  ...(partners.value ?? [])
    .filter((p) => p.isActive || p.id === props.referral.referredToId)
    .map((p) => ({
      label: p.isActive ? p.name : `${p.name} (inactive)`,
      value: p.id,
    })),
])

const serviceClassOptions: DropdownOption[] = [
  NOT_SELECTED,
  ...REFERRAL_SERVICE_CLASSES.map((serviceClass) => ({
    label: REFERRAL_SERVICE_CLASS_LABELS[serviceClass],
    value: serviceClass,
  })),
]

const onSubmit = (data: BoothFormValues) => {
  updateBooth({
    path: { id: props.referral.id },
    body: boothPayload(data, isAdult.value),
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
          name="referredToId"
          label="Clinic referred to"
          :dropdownOptions="partnerOptions"
          placeholder="Select a clinic"
        />
        <RHFDropdown
          name="classOfService"
          label="Class of service"
          :dropdownOptions="serviceClassOptions"
          placeholder="Select a class of service"
        />
        <RHFDropdown
          name="memberInChargeId"
          label="PN member in charge"
          :dropdownOptions="pnMemberOptions"
          placeholder="Select a PN member"
        />
        <div class="flex items-end pb-2">
          <Tooltip
            v-if="isAdult"
            :id="guardiansTooltipId"
            :content="GUARDIANS_NOT_APPLICABLE_TOOLTIP"
          >
            <FormCheckbox
              name="guardiansContacted"
              label="Guardians contacted"
              :disabled="isAdult"
              :describedBy="isAdult ? guardiansTooltipId : undefined"
            />
          </Tooltip>
          <FormCheckbox
            v-else
            name="guardiansContacted"
            label="Guardians contacted"
            :disabled="isAdult"
            :describedBy="isAdult ? guardiansTooltipId : undefined"
          />
        </div>
      </div>

      <div class="pt-2">
        <RHFTextArea
          name="descriptionOfService"
          label="Description of service"
          :rows="3"
          placeholder="Describe the service the patient is referred for..."
        />
        <RHFTextArea
          name="patientSummaryFromScreening"
          label="Patient summary from screening"
          :rows="3"
          placeholder="Summarise the patient from screening..."
        />
        <RHFTextArea
          name="remarksAtBooth"
          label="Remarks"
          :rows="3"
          placeholder="Type any remarks from the booth..."
        />
      </div>

      <div class="flex justify-end">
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
