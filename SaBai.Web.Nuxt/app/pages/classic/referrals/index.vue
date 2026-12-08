<script setup lang="ts">
import { ref } from 'vue'
import { useQuery } from '@tanstack/vue-query'
import { saBaiAPIEndpointsReferralsListGetEndpointQueryOptions } from '#classic/sdk-hooks'
import PageHeader from '~/classic/components/PageHeader.vue'
import LoadingSpinner from '~/classic/components/LoadingSpinner.vue'
import ReferralList from '~/classic/components/referrals/ReferralList.vue'
import ReferralRunsView from '~/classic/components/referrals/ReferralRunsView.vue'
import ReferralViewToggle from '~/classic/components/referrals/ReferralViewToggle.vue'
import type { ReferralView } from '~/classic/components/referrals/referralViewToggle'
import ReferralsLayout from '~/classic/components/referrals/ReferralsLayout.vue'
import { apiConfig } from '~/classic/lib/api/config'
import { paths } from '~/classic/utils/paths'

definePageMeta({ layout: 'classic' })

const view = ref<ReferralView>('list')
const setView = (next: ReferralView) => {
  view.value = next
}
const {
  data: referrals,
  isLoading,
  isError,
} = useQuery(saBaiAPIEndpointsReferralsListGetEndpointQueryOptions(apiConfig))
</script>

<template>
  <ReferralsLayout>
    <div class="min-h-screen flex-1 p-4 sm:p-6">
      <PageHeader
        :breadcrumbs="[{ label: 'Home', href: paths.home() }, { label: 'Referrals' }]"
        title="Referrals"
        description="Track patients referred for further care."
      >
        <template #actions>
          <ReferralViewToggle :view="view" :onChange="setView" />
        </template>
      </PageHeader>
      <div class="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
        <h1 v-if="isError" class="text-red-500">An error has occurred!</h1>
        <LoadingSpinner
          v-else-if="isLoading"
          message="Loading referrals..."
          className="p-12"
        />
        <div
          v-else-if="!referrals || referrals.length === 0"
          class="p-12 text-center text-slate-500"
        >
          No referrals yet. Referrals made during consults or dental visits will
          appear here.
        </div>
        <ReferralRunsView v-else-if="view === 'runs'" :referrals="referrals" />
        <ReferralList v-else :referrals="referrals" />
      </div>
    </div>
  </ReferralsLayout>
</template>
