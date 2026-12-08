<script setup lang="ts">
import PatientPhoto from '~/classic/components/PatientPhoto.vue'
import PatientCode from '~/classic/components/PatientCode.vue'
import PatientCard from '~/classic/components/PatientCard.vue'
import PatientCardList from '~/classic/components/PatientCardList.vue'
import TableHeader from '~/classic/components/TableHeader.vue'
import TableRow from '~/classic/components/TableRow.vue'
import TableCell from '~/classic/components/TableCell.vue'
import ReferralLinks from '~/classic/components/referrals/ReferralLinks.vue'
import ReferralSummary from '~/classic/components/referrals/ReferralSummary.vue'
import ReferralStateDropdown from '~/classic/components/referrals/ReferralStateDropdown.vue'
import { usePatientDisplayIds } from '~/classic/lib/context/PatientsContext'
import { formatPatientNameWithId } from '~/classic/lib/utils/patient'
import type { ReferralListItem } from './referralList'

/**
 * The referrals as stacked cards on mobile and a table from `md` up. Each row
 * links to the referral and the patient's consults, and changes its status.
 */
defineProps<{ referrals: ReferralListItem[] }>()

const displayIdOf = usePatientDisplayIds()
</script>

<template>
  <!-- Mobile screens: stacked cards -->
  <PatientCardList>
    <PatientCard
      v-for="referral in referrals"
      :key="referral.id"
      :patientId="referral.patientId"
      :hasPhoto="referral.hasPhoto"
      :name="formatPatientNameWithId(
        displayIdOf(referral.patientId),
        referral.patientName,
      )"
    >
      <template #patientCode>
        <PatientCode
          :villageCode="referral.villageCode"
          :villageColorHex="referral.villageColorHex"
          :displayId="displayIdOf(referral.patientId) ?? referral.villageCode"
        />
      </template>
      <div class="space-y-1 text-sm">
        <ReferralSummary :referral="referral" />
      </div>
      <div class="w-full">
        <ReferralStateDropdown
          :referralId="referral.id"
          :referralState="referral.referralState"
        />
      </div>
      <ReferralLinks :referral="referral" />
    </PatientCard>
  </PatientCardList>

  <!-- Tablet and desktop screens: full table -->
  <div class="hidden overflow-x-auto md:block">
    <table class="min-w-full divide-y divide-slate-200">
      <TableHeader
        :headers="[
          'Photo',
          'Referral Summary',
          'Referral Status',
          'Actions',
        ]"
      />
      <tbody class="divide-y divide-slate-200 bg-white">
        <TableRow v-for="referral in referrals" :key="referral.id">
          <TableCell>
            <PatientPhoto
              :patientId="referral.patientId"
              :hasPhoto="referral.hasPhoto"
            />
          </TableCell>
          <TableCell>
            <div class="w-28 space-y-1 whitespace-normal text-sm sm:w-auto">
              <p class="font-medium text-slate-900">
                <PatientCode
                  :villageCode="referral.villageCode"
                  :villageColorHex="referral.villageColorHex"
                  :displayId="displayIdOf(referral.patientId) ?? referral.villageCode"
                />
              </p>
              <p class="text-slate-900">{{
                formatPatientNameWithId(
                  displayIdOf(referral.patientId),
                  referral.patientName,
                )
              }}</p>
              <ReferralSummary :referral="referral" />
            </div>
          </TableCell>
          <TableCell>
            <div class="w-24 sm:w-48">
              <ReferralStateDropdown
                :referralId="referral.id"
                :referralState="referral.referralState"
              />
            </div>
          </TableCell>
          <TableCell>
            <div class="w-44">
              <ReferralLinks :referral="referral" />
            </div>
          </TableCell>
        </TableRow>
      </tbody>
    </table>
  </div>
</template>
