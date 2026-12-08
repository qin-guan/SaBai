<script setup lang="ts">
import { useQuery } from '@tanstack/vue-query'
import { saBaiAPIEndpointsReferralPartnersListGetEndpointQueryOptions } from '#classic/sdk-hooks'
import { apiConfig } from '~/classic/lib/api/config'
import PageHeader from '~/classic/components/PageHeader.vue'
import LoadingSpinner from '~/classic/components/LoadingSpinner.vue'
import TableHeader from '~/classic/components/TableHeader.vue'
import AddPartnerModal from '~/classic/components/referral-partners/AddPartnerModal.vue'
import PartnerRow from '~/classic/components/referral-partners/PartnerRow.vue'
import { paths } from '~/classic/utils/paths'

definePageMeta({ layout: 'classic' })

const {
  data: partners,
  isLoading,
  isError,
} = useQuery(saBaiAPIEndpointsReferralPartnersListGetEndpointQueryOptions(apiConfig))
</script>

<template>
  <div class="min-h-screen bg-slate-50 p-8">
    <div class="max-w-5xl">
      <PageHeader
        :breadcrumbs="[
          { label: 'Home', href: paths.home() },
          { label: 'Settings', href: paths.settings() },
          { label: 'Referral Partners' },
        ]"
        title="Referral Partners"
        description="Manage referral partners."
      >
        <template #actions><AddPartnerModal /></template>
      </PageHeader>
      <div class="bg-white rounded-xl shadow border border-slate-200 overflow-hidden">
        <h1 v-if="isError" class="text-red-500">An error has occurred!</h1>
        <LoadingSpinner
          v-else-if="isLoading"
          message="Loading referral partners..."
          className="p-12"
        />
        <div v-else-if="!partners || partners.length === 0" class="p-12 text-center text-slate-500">
          No referral partner found. Add a new record to get started.
        </div>
        <div v-else class="overflow-x-auto">
          <table class="min-w-full divide-y divide-slate-200">
            <TableHeader :headers="['Name', 'Remarks', 'Active', 'Actions']" />
            <tbody class="bg-white divide-y divide-slate-200">
              <PartnerRow v-for="partner in partners" :key="partner.id" v-bind="partner" />
            </tbody>
          </table>
        </div>
      </div>
    </div>
  </div>
</template>
