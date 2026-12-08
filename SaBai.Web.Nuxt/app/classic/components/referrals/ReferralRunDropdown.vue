<script setup lang="ts">
import { computed } from 'vue'
import { useMutation, useQuery, useQueryClient } from '@tanstack/vue-query'
import toast from '~/classic/lib/toast'
import { HiChevronDown } from '~/classic/icons'
import {
  saBaiAPIEndpointsReferralRunsListGetEndpointQueryKey,
  saBaiAPIEndpointsReferralRunsListGetEndpointQueryOptions,
  saBaiAPIEndpointsReferralsGetEndpointQueryKey,
  saBaiAPIEndpointsReferralsListGetEndpointQueryKey,
  saBaiAPIEndpointsReferralsUpdateRunPatchEndpointMutationOptions,
} from '#classic/sdk-hooks'
import { apiConfig } from '~/classic/lib/api/config'
import { getApiErrorMessage } from '~/classic/lib/api/errors'
import { fromRunOption, NO_RUN, toRunOptions } from '~/classic/lib/utils/referralRun'
import { syncSelectValue } from './controlledSelect'

/**
 * Run dropdown for a referral: schedules it on a run, moves it, or
 * unschedules it. Saves on change (`PATCH /referrals/{id}/run`, which changes
 * nothing else) and refreshes the referral and run queries.
 *
 * Closed and past runs are listed but disabled, except the run already saved,
 * which stays so it shows what is saved even after it has closed.
 */
const props = defineProps<{
  referralId: string
  referralRunId: string | null
}>()

const { data: runs } = useQuery(
  saBaiAPIEndpointsReferralRunsListGetEndpointQueryOptions(apiConfig),
)

const queryClient = useQueryClient()
const { mutate, isPending } = useMutation({
  ...saBaiAPIEndpointsReferralsUpdateRunPatchEndpointMutationOptions(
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
      queryClient.invalidateQueries({
        queryKey: saBaiAPIEndpointsReferralRunsListGetEndpointQueryKey(),
      }),
    ])
    toast.success('Bus run updated')
  },
  // e.g. 409 when the run stopped accepting new referrals meanwhile.
  onError: (error) =>
    toast.error(getApiErrorMessage(error, 'Failed to update bus run')),
})

const options = computed(() =>
  toRunOptions(runs.value ?? [], props.referralRunId),
)

const handleChange = (event: Event) => {
  const select = event.target as HTMLSelectElement
  mutate({
    path: { id: props.referralId },
    body: { referralRunId: fromRunOption(select.value) },
  })
  // Controlled, as in React: it shows the saved run until the refetch.
  syncSelectValue(select, props.referralRunId ?? NO_RUN)
}
</script>

<template>
  <label class="relative block">
    <span class="sr-only">Bus run</span>
    <!-- Until the runs load, the saved run has no option to show. -->
    <select
      :ref="(element) => syncSelectValue(element as HTMLSelectElement | null, referralRunId ?? NO_RUN)"
      :disabled="!runs || isPending"
      class="w-full cursor-pointer appearance-none rounded-lg border border-slate-300 bg-white py-2 pl-3 pr-9 text-sm text-slate-900 focus:border-blue-400 focus:outline-none focus:ring-2 focus:ring-blue-400 disabled:cursor-wait disabled:bg-slate-100 disabled:text-slate-500"
      @change="handleChange"
    >
      <option
        v-for="option in options"
        :key="option.value"
        :value="option.value"
        :disabled="option.disabled"
      >{{ option.label }}</option>
    </select>
    <HiChevronDown class="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
  </label>
</template>
