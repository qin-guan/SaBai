<script setup lang="ts">
import { HiOutlineEye, HiOutlinePencilSquare } from '~/classic/icons'
import ReferralPdfButton from '~/classic/components/referrals/ReferralPdfButton.vue'
import { paths } from '~/classic/utils/paths'
import type { ReferralListItem } from './referralList'

/** The links of a referral in `ReferralList` (a local component of ReferralList.tsx). */
defineProps<{ referral: ReferralListItem }>()
</script>

<template>
  <div class="flex w-full flex-col gap-2">
    <NuxtLink
      :to="paths.referralsDetail(referral.id)"
      class="inline-flex items-center justify-center gap-2 whitespace-normal rounded-lg bg-emerald-600 px-3 py-2 text-center text-sm text-white transition hover:bg-emerald-700"
    >
      <HiOutlinePencilSquare class="h-5 w-5 shrink-0" />
      Referral Details
    </NuxtLink>
    <NuxtLink
      :to="paths.consultsDetail(referral.patientId)"
      class="inline-flex items-center justify-center gap-2 whitespace-normal rounded-lg border border-slate-300 px-3 py-2 text-center text-sm text-slate-800 transition hover:bg-slate-50"
    >
      <HiOutlineEye class="h-5 w-5 shrink-0" />
      Go to patient's consults
    </NuxtLink>
    <NuxtLink
      v-if="referral.kind === 'Dental'"
      :to="paths.dentalDetail(referral.patientId)"
      class="inline-flex items-center justify-center gap-2 whitespace-normal rounded-lg border border-slate-300 px-3 py-2 text-center text-sm text-slate-800 transition hover:bg-slate-50"
    >
      <HiOutlineEye class="h-5 w-5 shrink-0" />
      Go to dental consultation
    </NuxtLink>
    <ReferralPdfButton
      :referralId="referral.id"
      size="small"
      className="w-full whitespace-normal text-center"
    />
  </div>
</template>
