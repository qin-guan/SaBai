<script setup lang="ts">
import { TextNodes } from '~/classic/components/scanFace/textNodes'
import ReferralKindBadge from '~/classic/components/referrals/ReferralKindBadge.vue'
import { REFERRAL_PRIORITY_LABELS } from '~/classic/lib/constants/referralPriorities'
import { formatRun } from '~/classic/lib/utils/referralRun'
import { formatVisitDate } from '~/classic/lib/utils/visit'
import type { ReferralListItem } from './referralList'

/** What the referral is for: its short summary (if any), reason, visit and run. */
defineProps<{ referral: ReferralListItem }>()
</script>

<template>
  <p
    v-if="referral.referralSummary"
    class="wrap-break-word font-medium text-slate-900"
  >{{ referral.referralSummary }}</p>
  <p class="text-slate-600"><ReferralKindBadge :kind="referral.kind" /><TextNodes :parts="[' Referred for:', ' ', referral.referredFor]" /></p>
  <p v-if="referral.priority" class="text-slate-600"><TextNodes :parts="['Priority: ', REFERRAL_PRIORITY_LABELS[referral.priority]]" /></p>
  <p
    v-if="referral.recommendedFacility"
    class="wrap-break-word text-slate-600"
  ><TextNodes :parts="['Recommended facility: ', referral.recommendedFacility]" /></p>
  <p class="text-slate-500"><TextNodes :parts="[referral.kind === 'Dental' ? 'Dental consult on' : 'Visited on', ':', ' ', formatVisitDate(referral.consultDate)]" /></p>
  <p class="text-slate-500"><TextNodes
    :parts="[
      'Bus run:',
      ' ',
      referral.runDate && referral.runTime
        ? formatRun(referral.runDate, referral.runTime)
        : 'Not scheduled',
    ]"
  /></p>
</template>
