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

const ids = { fingers: useId(), hand: useId(), light: useId() }
const YES_NO: Option[] = [{ label: 'Yes', value: 'yes' }, { label: 'No', value: 'no' }]
const valueOf = (answer: boolean | null) => (answer === null ? '' : answer ? 'yes' : 'no')
</script>

<template>
  <fieldset class="mt-1 flex flex-col gap-1.5 border border-dashed border-border px-2 py-1.5" :aria-invalid="props.error ? true : undefined">
    <legend class="px-1 text-xs font-semibold text-muted-foreground touch:text-sm">
      {{ props.label }}: low-vision checks
    </legend>
    <div v-for="check in LOW_VISION_CHECKS" :key="check.key" class="flex flex-wrap items-center gap-x-2 gap-y-1">
      <span :id="ids[check.key]" class="min-w-32 text-xs font-semibold touch:text-sm">{{ check.title }} ({{ check.short }})</span>
      <ChoiceGroup
        :model-value="valueOf(props.answers[check.key])"
        :labelledby="ids[check.key]"
        :options="YES_NO"
        @update:model-value="(v: string) => emit('change', check.key, v === '' ? null : v === 'yes')"
      />
    </div>
    <p v-if="props.error" class="text-xs font-medium text-destructive touch:text-sm" role="alert">
      {{ props.error }}
    </p>
  </fieldset>
</template>
