<script setup lang="ts">
import { useQuery } from '@tanstack/vue-query'
import { saBaiAPIEndpointsReferralsListGetEndpointQueryOptions } from '#classic/sdk-hooks'
import PatientTopMenuLayout from '~/classic/components/layouts/PatientTopMenuLayout.vue'
import { apiConfig } from '~/classic/lib/api/config'
import { paths } from '~/classic/utils/paths'

/**
 * Patient search bar for the referrals pages. Picking a patient opens their
 * latest referral, or their patient page if they have never been referred.
 */
const { data: referrals } = useQuery(
  saBaiAPIEndpointsReferralsListGetEndpointQueryOptions(apiConfig),
)

const getPatientLink = (patientId: string) => {
  // Assumes the list is ordered newest first, so the first match is the latest referral.
  const latestReferral = referrals.value?.find(
    (referral) => referral.patientId === patientId,
  )

  return latestReferral
    ? paths.referralsDetail(latestReferral.id)
    : paths.patientDetail(patientId)
}
</script>

<template>
  <PatientTopMenuLayout :get-patient-link="getPatientLink">
    <slot />
  </PatientTopMenuLayout>
</template>
