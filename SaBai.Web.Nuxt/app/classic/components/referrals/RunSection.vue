<script setup lang="ts">
import { useId } from 'vue'
import { TextNodes } from '~/classic/components/scanFace/textNodes'
import ReferralList from '~/classic/components/referrals/ReferralList.vue'
import type { ReferralListItem } from './referralList'

/** One bus run of `ReferralRunsView` (a local component of ReferralRunsView.tsx). */
defineProps<{
  title: string
  referrals: ReferralListItem[]
}>()

const countText = (count: number) =>
  `${count} ${count === 1 ? 'referral' : 'referrals'}`

const headingId = useId()
</script>

<template>
  <section :aria-labelledby="headingId">
    <h3
      :id="headingId"
      class="border-b border-slate-200 px-4 py-2 text-sm font-semibold text-slate-700"
    ><TextNodes :parts="[title, ' · ', countText(referrals.length)]" /></h3>
    <ReferralList :referrals="referrals" />
  </section>
</template>
