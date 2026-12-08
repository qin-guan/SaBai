<script setup lang="ts">
import { useQuery } from '@tanstack/vue-query'
import { saBaiAPIEndpointsReferralRunsListGetEndpointQueryOptions } from '#classic/sdk-hooks'
import RHFDropdown from '~/classic/components/interactive/RHF/RHFDropdown.vue'
import { apiConfig } from '~/classic/lib/api/config'
import { toRunOptions } from '~/classic/lib/utils/referralRun'

/**
 * Run picker for a form: schedules the referral on a run, or leaves it
 * unscheduled. Only runs accepting new referrals on or after today can be
 * chosen; closed and past runs are listed but disabled.
 *
 * Must be rendered inside a `FormProvider` whose values include `name`.
 */
withDefaults(defineProps<{ name?: string }>(), { name: 'referralRunId' })

const { data: runs, isError } = useQuery(
  saBaiAPIEndpointsReferralRunsListGetEndpointQueryOptions(apiConfig),
)
</script>

<template>
  <div>
    <RHFDropdown
      :name="name"
      label="Bus Run"
      :dropdownOptions="toRunOptions(runs ?? [])"
    />
    <p v-if="isError" class="text-sm text-red-600">
      Could not load the bus runs. You can schedule the referral later from
      its details page.
    </p>
  </div>
</template>
