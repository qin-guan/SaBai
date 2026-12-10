<script setup lang="ts">
import { computed } from 'vue'
import { useFormContext, useWatch } from '~/classic/lib/form'
import type { EyesightFormValues } from '~/classic/types/eyesight'
import {
  legacyLowVisionAnswers,
  lowVisionAcuity,
  needsLowVisionChecks,
  type AcuityField,
  type LowVisionAnswers,
} from '~/classic/lib/utils/lowVision'

const LOW_VISION_CHECKS = [
  ['fingers', 'Counting fingers'],
  ['hand', 'Hand movement'],
  ['light', 'Light perception'],
] as const

/**
 * Independent counting fingers / hand movement / light perception answers for
 * one acuity reading. Records saved before the checks were independent have no
 * answers, so they are derived from the CF/HM/LP/NLP code.
 */
const props = defineProps<{ name: AcuityField; label: string }>()

const { control, getValues, setValue } = useFormContext<EyesightFormValues>()!
const reading = useWatch({ control, name: props.name })
const results = useWatch({ control, name: 'lowVisionResults' })

const value = computed(() => String(reading.value ?? '').trim().toUpperCase())
const answers = computed(
  () => results.value?.[props.name] ?? legacyLowVisionAnswers(value.value),
)
// Other Snellen readings do not use the low-vision checks.
const disabled = computed(
  () => value.value.startsWith('6/') && !needsLowVisionChecks(value.value),
)

function record(check: keyof LowVisionAnswers, answer: boolean) {
  const updated = { ...answers.value, [check]: answer }
  setValue(
    'lowVisionResults',
    { ...getValues('lowVisionResults'), [props.name]: updated },
    { shouldDirty: true },
  )
  setValue(
    props.name,
    needsLowVisionChecks(value.value) ? value.value : lowVisionAcuity(updated),
    { shouldDirty: true, shouldValidate: true },
  )
}
</script>

<template>
  <fieldset class="mt-3 space-y-2">
    <legend class="text-sm font-medium text-slate-700">{{ label }}: low vision</legend>
    <p class="text-xs text-slate-600">
      For 6/60, 6/120, or an unreadable top row, complete all three checks.
    </p>
    <div
      v-for="[check, title] in LOW_VISION_CHECKS"
      :key="check"
      role="group"
      :aria-label="title"
      class="flex flex-wrap items-center gap-2 text-sm text-slate-700"
    >
      <span class="w-36">{{ title }}</span>
      <button
        v-for="answer in [true, false]"
        :key="String(answer)"
        type="button"
        :disabled="disabled"
        :aria-pressed="!disabled && answers[check] === answer"
        class="rounded border border-slate-300 bg-white px-3 py-1 transition aria-pressed:border-indigo-700 aria-pressed:bg-indigo-700 aria-pressed:font-semibold aria-pressed:text-white disabled:opacity-40"
        @click="record(check, answer)"
      >
        {{ answer ? 'Yes' : 'No' }}
      </button>
    </div>
  </fieldset>
</template>
