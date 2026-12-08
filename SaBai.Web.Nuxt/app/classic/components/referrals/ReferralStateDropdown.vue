<script setup lang="ts">
import { useMutation, useQueryClient } from '@tanstack/vue-query'
import toast from '~/classic/lib/toast'
import { HiChevronDown } from '~/classic/icons'
import {
  saBaiAPIEndpointsReferralsGetEndpointQueryKey,
  saBaiAPIEndpointsReferralsListGetEndpointQueryKey,
  saBaiAPIEndpointsReferralsUpdateStatePatchEndpointMutationOptions,
} from '#classic/sdk-hooks'
import { apiConfig } from '~/classic/lib/api/config'
import { getApiErrorMessage } from '~/classic/lib/api/errors'
import {
  REFERRAL_STATES,
  type ReferralState,
} from '~/classic/lib/constants/referralStates'
import { syncSelectValue } from './controlledSelect'

/**
 * Status dropdown for a referral. Saves on change and refreshes the referral
 * list and detail queries so every view shows the new status.
 */
const props = defineProps<{
  referralId: string
  referralState: ReferralState
}>()

const queryClient = useQueryClient()
const { mutate, isPending } = useMutation({
  ...saBaiAPIEndpointsReferralsUpdateStatePatchEndpointMutationOptions(
    apiConfig,
  ),
  onSuccess: async () => {
    await Promise.all([
      queryClient.invalidateQueries({
        queryKey: saBaiAPIEndpointsReferralsListGetEndpointQueryKey(),
      }),
      queryClient.invalidateQueries({
        queryKey: saBaiAPIEndpointsReferralsGetEndpointQueryKey({
          path: { id: props.referralId },
        }),
      }),
    ])
    toast.success('Referral status updated')
  },
  onError: (error) =>
    toast.error(
      getApiErrorMessage(error, 'Failed to update referral status'),
    ),
})

const handleChange = (event: Event) => {
  const select = event.target as HTMLSelectElement
  mutate({
    path: { id: props.referralId },
    body: { referralState: select.value as ReferralState },
  })
  // Controlled, as in React: it shows the saved status until the refetch.
  syncSelectValue(select, props.referralState)
}
</script>

<template>
  <label class="relative block">
    <span class="sr-only">Referral status</span>
    <select
      :ref="(element) => syncSelectValue(element as HTMLSelectElement | null, referralState)"
      :disabled="isPending"
      class="w-full cursor-pointer appearance-none rounded-lg border border-slate-300 bg-white py-2 pl-3 pr-9 text-sm text-slate-900 focus:border-blue-400 focus:outline-none focus:ring-2 focus:ring-blue-400 disabled:cursor-wait disabled:bg-slate-100 disabled:text-slate-500"
      @change="handleChange"
    >
      <option v-for="state in REFERRAL_STATES" :key="state" :value="state">{{ state }}</option>
    </select>
    <HiChevronDown class="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
  </label>
</template>
