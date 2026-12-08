<script setup lang="ts">
import { toast } from 'vue-sonner'
import { referralRunLabel } from '@/utils/referralRun'

/**
 * Schedules a referral on a run, moves it to another, or unschedules it. Saves
 * as soon as a run is picked (like the status on the referral list); only the
 * run is sent, so it never overwrites other edits to the referral.
 */
const props = defineProps<{
  referralId: string
  patientName?: string
  referralRunId: string | null
  runDate: string | null
  runTime: string | null
}>()

const update = useUpdateReferralRun()
const { data: runs } = useReferralRunsList()

/** Bumped when a change fails, so the select goes back to the saved run. */
const resetKey = ref(0)
const currentLabel = computed(() => referralRunLabel(props))

function onChange(value: string) {
  const referralRunId = value || null
  if (referralRunId === props.referralRunId)
    return
  const run = runs.value?.find(r => r.id === referralRunId)
  update.mutate(
    { id: props.referralId, patientName: props.patientName, referralRunId, runLabel: run ? `${run.date} ${run.time.slice(0, 5)}` : undefined },
    {
      onSuccess: outcome => notifySaved(outcome, referralRunId ? 'Referral scheduled.' : 'Referral unscheduled.'),
      onError: (error) => {
        resetKey.value++
        toast.error(getApiErrorMessage(error, "Couldn't change the run. Choose a run that's still taking new referrals."))
      },
    },
  )
}
</script>

<template>
  <ReferralRunSelect
    :key="resetKey"
    :model-value="props.referralRunId ?? ''"
    :current-run-id="props.referralRunId"
    :current-run-label="currentLabel"
    :disabled="update.isPending.value"
    none-label="Not scheduled"
    aria-label="Referral run"
    @update:model-value="onChange"
  />
</template>
