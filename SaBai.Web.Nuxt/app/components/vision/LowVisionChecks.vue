<script setup lang="ts">
import type { Option } from '~/utils/options'

/**
 * The three low-vision checks for one acuity reading, each a yes/no answer
 * recorded independently: counting fingers (CF), hand movement (HM) and light
 * perception (LP). An answer is chosen again to clear it. Which reading
 * the answers produce (and the 6/60 and 6/120 rule) is the form's business.
 */
const props = defineProps<{
  /** The reading's name, for the group label ("Right eye visual acuity"). */
  label: string
  answers: LowVisionAnswers
  error?: string | null
}>()
const emit = defineEmits<{ change: [check: keyof LowVisionAnswers, answer: boolean | null] }>()

const YES_NO: Option[] = [{ label: 'Yes', value: 'yes' }, { label: 'No', value: 'no' }]
const valueOf = (answer: boolean | null) => (answer === null ? '' : answer ? 'yes' : 'no')
</script>

<template>
  <!-- A repeated-item box (like the consult's diagnoses) under its reading; the checks are inline to keep it short. -->
  <fieldset class="m-0 flex min-w-0 flex-col gap-2 border border-border bg-stripe p-3" :aria-invalid="props.error ? true : undefined">
    <legend class="float-left mb-1 w-full p-0 text-xs font-bold text-foreground touch:text-sm">
      {{ props.label }}: low-vision checks
    </legend>
    <ChoiceField v-for="check in LOW_VISION_CHECKS" v-slot="{ labelledby }" :key="check.key" :label="`${check.title} (${check.short})`" inline>
      <ChoiceGroup
        :model-value="valueOf(props.answers[check.key])"
        :labelledby="labelledby"
        :options="YES_NO"
        @update:model-value="(v: string) => emit('change', check.key, v === '' ? null : v === 'yes')"
      />
    </ChoiceField>
    <p v-if="props.error" class="text-xs font-medium text-destructive touch:text-sm" role="alert">
      {{ props.error }}
    </p>
  </fieldset>
</template>
