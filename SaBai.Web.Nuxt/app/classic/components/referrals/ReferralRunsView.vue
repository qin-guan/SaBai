<script setup lang="ts">
import { computed } from 'vue'
import ReferralList from '~/classic/components/referrals/ReferralList.vue'
import DaySection from '~/classic/components/referrals/DaySection.vue'
import RunSection from '~/classic/components/referrals/RunSection.vue'
import { isCompletedReferralState } from '~/classic/lib/constants/referralStates'
import {
  formatRunDate,
  formatRunTime,
  groupReferralsByRun,
} from '~/classic/lib/utils/referralRun'
import type { ReferralListItem } from './referralList'

/**
 * Referrals grouped by the day of their bus run, then by run time, so the team
 * can see who goes out on each run. Referrals with no run are listed last.
 * Completed referrals are left out: they no longer need a run.
 */
const props = defineProps<{ referrals: ReferralListItem[] }>()

const countText = (count: number) =>
  `${count} ${count === 1 ? 'referral' : 'referrals'}`

const grouped = computed(() =>
  groupReferralsByRun(
    props.referrals.filter(
      (referral) => !isCompletedReferralState(referral.referralState),
    ),
  ),
)
</script>

<template>
  <div
    v-if="grouped.days.length === 0 && grouped.unscheduled.length === 0"
    class="p-12 text-center text-slate-500"
  >
    Every referral is completed. None need a bus run.
  </div>
  <div v-else class="divide-y divide-slate-300">
    <DaySection
      v-for="day in grouped.days"
      :key="day.date"
      :title="formatRunDate(day.date)"
    >
      <RunSection
        v-for="run in day.runs"
        :key="run.runId"
        :title="formatRunTime(run.time)"
        :referrals="run.referrals"
      />
    </DaySection>
    <DaySection
      v-if="grouped.unscheduled.length > 0"
      :title="`Not scheduled · ${countText(grouped.unscheduled.length)}`"
    >
      <ReferralList :referrals="grouped.unscheduled" />
    </DaySection>
  </div>
</template>
