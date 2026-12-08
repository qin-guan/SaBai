<script setup lang="ts">
import { computed } from 'vue'
import { useFormContext, useWatch } from '~/classic/lib/form'
import type { EyesightFormValues } from '~/classic/types/eyesight'
import {
  answersFor,
  LOW_VISION_CHECKS,
  lowVisionAcuity,
  needsLowVisionChecks,
  normalizeLowVisionResults,
  type AcuityField,
  type LowVisionAnswers,
} from '~/utils/lowVision'

/**
 * The three low-vision checks (counting fingers, hand movement, light perception)
 * for one acuity reading, each answered yes or no independently. Records saved before
 * the answers existed show the answers their CF/HM/LP/NLP code implies. Choosing an
 * answer sets the reading to the code it stands for, except a 6/60 or 6/120 chart
 * reading, which stays. Must be inside the eyesight form's `FormProvider`.
 */
const props = defineProps<{ name: AcuityField; label: string }>()

const { control, getValues, setValue } = useFormContext<EyesightFormValues>()!
const reading = useWatch({ control, name: props.name })
const results = useWatch({ control, name: 'lowVisionResults' })

const value = computed(() => String(reading.value ?? '').trim().toUpperCase())
const answers = computed(() => answersFor(normalizeLowVisionResults(results.value), props.name, value.value))
// A chart reading other than 6/60 or 6/120 does not use the checks.
const disabled = computed(() => value.value.startsWith('6/') && !needsLowVisionChecks(value.value))

function record(check: keyof LowVisionAnswers, answer: boolean) {
  const updated = { ...answers.value, [check]: answer }
  setValue(
    'lowVisionResults',
    { ...normalizeLowVisionResults(getValues('lowVisionResults')), [props.name]: updated },
    { shouldDirty: true },
  )
  setValue(props.name, needsLowVisionChecks(value.value) ? value.value : lowVisionAcuity(updated), {
    shouldDirty: true,
    shouldValidate: true,
  })
}
</script>

<template>
  <fieldset class="mt-3 space-y-2">
    <legend class="text-sm font-medium">{{ label }}: low vision</legend>
    <p class="text-xs text-slate-600">
      For 6/60, 6/120, or an unreadable top row, complete all three checks.
    </p>
    <div
      v-for="check in LOW_VISION_CHECKS"
      :key="check.key"
      role="group"
      :aria-label="check.title"
      class="flex flex-wrap items-center gap-2 text-sm"
    >
      <span>{{ check.title }}</span>
      <button
        v-for="answer in [true, false]"
        :key="String(answer)"
        type="button"
        :disabled="disabled"
        :aria-pressed="!disabled && answers[check.key] === answer"
        class="rounded border px-3 py-1 aria-pressed:border-emerald-600 aria-pressed:bg-emerald-100 disabled:opacity-40"
        @click="record(check.key, answer)"
      >
        {{ answer ? 'Yes' : 'No' }}
      </button>
    </div>
  </fieldset>
</template>
