<script lang="ts">
import type { SaBaiAPIEndpointsReferralsGetResponse } from '@sabai/sdk/types'

export type ReferralMoney = Pick<
  SaBaiAPIEndpointsReferralsGetResponse,
  'id' | 'amountPaidUsd' | 'amountPaidRiels' | 'memberWhoPaidId'
>
</script>

<script setup lang="ts">
import { FormProvider, useForm } from '~/classic/lib/form'
import toast from '~/classic/lib/toast'
import { useMutation, useQueryClient } from '@tanstack/vue-query'
import {
  saBaiAPIEndpointsReferralsGetEndpointQueryKey,
  saBaiAPIEndpointsReferralsListGetEndpointQueryKey,
  saBaiAPIEndpointsReferralsUpdateMoneyPatchEndpointMutationOptions,
} from '#classic/sdk-hooks'
import RHFDropdown from '~/classic/components/interactive/RHF/RHFDropdown.vue'
import RHFInput from '~/classic/components/interactive/RHF/RHFInput.vue'
import Button from '~/classic/components/interactive/Button/Button.vue'
import { usePnMemberOptions } from '~/classic/components/referrals/referralFormOptions'
import { apiConfig } from '~/classic/lib/api/config'
import { getApiErrorMessage } from '~/classic/lib/api/errors'
import {
  type MoneyFormValues,
  RIELS_AMOUNT_ERROR,
  USD_AMOUNT_ERROR,
  isValidRiels,
  isValidUsd,
  moneyPayload,
} from '~/classic/lib/utils/referralMoney'

/**
 * Money section of the referral details accordion: how much was paid, in USD
 * and/or riels, and which PN member paid. Saves only the money fields.
 */
const props = defineProps<{ referral: ReferralMoney }>()

const pnMemberOptions = usePnMemberOptions(() => props.referral.memberWhoPaidId)

const queryClient = useQueryClient()
const { mutate: updateMoney, isPending } = useMutation({
  ...saBaiAPIEndpointsReferralsUpdateMoneyPatchEndpointMutationOptions(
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
    toast.success('Payment details saved')
  },
  onError: (error) =>
    toast.error(getApiErrorMessage(error, 'Failed to save payment details')),
})

const methods = useForm<MoneyFormValues>({
  defaultValues: {
    amountPaidUsd: props.referral.amountPaidUsd?.toString() ?? '',
    amountPaidRiels: props.referral.amountPaidRiels?.toString() ?? '',
    memberWhoPaidId: props.referral.memberWhoPaidId ?? '',
  },
})

const onSubmit = (data: MoneyFormValues) => {
  updateMoney({
    path: { id: props.referral.id },
    body: moneyPayload(data),
  })
}

const usdRegisterOptions = {
  validate: (value: string) => isValidUsd(value) || USD_AMOUNT_ERROR,
}
const rielsRegisterOptions = {
  validate: (value: string) => isValidRiels(value) || RIELS_AMOUNT_ERROR,
}
</script>

<template>
  <FormProvider v-bind="methods">
    <form
      class="space-y-6 pt-6"
      novalidate
      @submit="methods.handleSubmit(onSubmit)($event)"
    >
      <div class="grid grid-cols-1 gap-x-6 gap-y-4 sm:grid-cols-2">
        <RHFInput
          name="amountPaidUsd"
          label="Amount paid (USD)"
          type="number"
          inputmode="decimal"
          :min="0"
          step="0.01"
          placeholder="0.00"
          :registerOptions="usdRegisterOptions"
        />
        <RHFInput
          name="amountPaidRiels"
          label="Amount paid (Riels)"
          type="number"
          inputmode="numeric"
          :min="0"
          step="1"
          placeholder="0"
          :registerOptions="rielsRegisterOptions"
        />
        <RHFDropdown
          name="memberWhoPaidId"
          label="PN member who paid"
          :dropdownOptions="pnMemberOptions"
          placeholder="Select a PN member"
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
