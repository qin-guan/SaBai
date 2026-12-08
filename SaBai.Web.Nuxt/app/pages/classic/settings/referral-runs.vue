<script setup lang="ts">
import { useQuery } from '@tanstack/vue-query'
import { saBaiAPIEndpointsReferralRunsListGetEndpointQueryOptions } from '#classic/sdk-hooks'
import { apiConfig } from '~/classic/lib/api/config'
import PageHeader from '~/classic/components/PageHeader.vue'
import LoadingSpinner from '~/classic/components/LoadingSpinner.vue'
import TableHeader from '~/classic/components/TableHeader.vue'
import AddClinicDayModal from '~/classic/components/referral-runs/AddClinicDayModal.vue'
import AddRunModal from '~/classic/components/referral-runs/AddRunModal.vue'
import RunRow from '~/classic/components/referral-runs/RunRow.vue'
import { paths } from '~/classic/utils/paths'

definePageMeta({ layout: 'classic' })

const {
  data: runs,
  isLoading,
  isError,
} = useQuery(saBaiAPIEndpointsReferralRunsListGetEndpointQueryOptions(apiConfig))
</script>

<template>
  <div class="min-h-screen bg-slate-50 p-8">
    <div class="max-w-5xl">
      <PageHeader
        :breadcrumbs="[
          { label: 'Home', href: paths.home() },
          { label: 'Settings', href: paths.settings() },
          { label: 'Referral Runs' },
        ]"
        title="Referral Runs"
        description="Manage the runs that take referred patients out on each clinic day. Stop a run accepting new referrals once it is full or has left."
      >
        <template #actions>
          <div class="flex flex-wrap gap-2">
            <AddRunModal />
            <AddClinicDayModal />
          </div>
        </template>
      </PageHeader>
      <div class="bg-white rounded-xl shadow border border-slate-200 overflow-hidden">
        <h1 v-if="isError" class="text-red-500">An error has occurred!</h1>
        <LoadingSpinner v-else-if="isLoading" message="Loading referral runs..." className="p-12" />
        <div v-else-if="!runs || runs.length === 0" class="p-12 text-center text-slate-500">
          No referral runs found. Add a clinic day to get started.
        </div>
        <div v-else class="overflow-x-auto">
          <table class="min-w-full divide-y divide-slate-200">
            <TableHeader :headers="['Date', 'Time', 'Active', 'Referrals', 'Actions']" />
            <tbody class="bg-white divide-y divide-slate-200">
              <RunRow v-for="run in runs" :key="run.id" v-bind="run" />
            </tbody>
          </table>
        </div>
      </div>
    </div>
  </div>
</template>
