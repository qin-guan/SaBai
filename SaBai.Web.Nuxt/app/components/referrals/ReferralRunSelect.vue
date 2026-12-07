<script setup lang="ts">
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select'
import { formatRunLabel, runsToPick, todayIsoDate } from '@/utils/referralRun'

/**
 * Picks the run a referral is scheduled on (empty = not scheduled). Offers the
 * runs still accepting new referrals that have not left yet, plus the run the
 * referral is on now, so it shows even once that run is closed or past.
 */
const props = withDefaults(defineProps<{
  modelValue: string
  /** The run the referral is on now; always listed. */
  currentRunId?: string | null
  /** The date and time of the current run when the run list does not hold it (not cached yet). */
  currentRunLabel?: string
  disabled?: boolean
  /** Option for no run. */
  noneLabel?: string
}>(), { noneLabel: 'Not scheduled' })

const emit = defineEmits<{ 'update:modelValue': [value: string] }>()

const { data: runs, isLoading, isError } = useReferralRunsList()

const options = computed(() => {
  const today = todayIsoDate()
  return runsToPick((runs.value ?? []).filter(r => r.date >= today || r.id === props.currentRunId), props.currentRunId)
})

const missingCurrent = computed(() =>
  !!props.currentRunId && !options.value.some(r => r.id === props.currentRunId),
)
</script>

<template>
  <NativeSelect
    :model-value="props.modelValue"
    :disabled="props.disabled"
    :aria-busy="isLoading || undefined"
    @update:model-value="emit('update:modelValue', String($event ?? ''))"
  >
    <NativeSelectOption value="">
      {{ props.noneLabel }}
    </NativeSelectOption>
    <NativeSelectOption v-if="missingCurrent" :value="props.currentRunId!">
      {{ props.currentRunLabel ?? 'Current run' }}
    </NativeSelectOption>
    <NativeSelectOption v-for="run in options" :key="run.id" :value="run.id">
      {{ formatRunLabel(run) }}{{ run.isAcceptingNewReferrals ? '' : ' (closed)' }}
    </NativeSelectOption>
    <NativeSelectOption v-if="isError && !runs && options.length === 0" value="" disabled>
      Runs could not be loaded
    </NativeSelectOption>
  </NativeSelect>
</template>
