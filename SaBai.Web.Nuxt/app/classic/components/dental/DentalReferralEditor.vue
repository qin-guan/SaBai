<script setup lang="ts">
import { ref } from 'vue'
import Button from '~/classic/components/interactive/Button/Button.vue'
import {
  REFERRAL_PRIORITIES,
  REFERRAL_PRIORITY_LABELS,
} from '~/classic/lib/constants/referralPriorities'
import { REFERRED_FOR } from './dentalOptions'
import {
  FACILITY_MAX,
  NOTES_MAX,
  OTHER,
  REASON_MAX,
  type Draft,
} from './dentalReferrals'

/**
 * The fields of one referral. Not a <form>: the editor sits inside the dental
 * consultation's form, so Enter is swallowed instead of submitting that one.
 */
const props = defineProps<{
  initial: Draft
  submitLabel: string
  isSaving: boolean
  onSubmit: (draft: Draft) => void
  onCancel: () => void
}>()

const inputClass =
  'w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-200'

const draft = ref<Draft>(props.initial)
const set = <K extends keyof Draft>(key: K, value: Draft[K]) => {
  draft.value = { ...draft.value, [key]: value }
}

const priorityOptions = REFERRAL_PRIORITIES.map((value) => ({
  value,
  label: REFERRAL_PRIORITY_LABELS[value],
}))

const onKeyDown = (event: KeyboardEvent) => {
  if (
    event.key === 'Enter' &&
    (event.target as HTMLElement).tagName === 'INPUT'
  ) {
    event.preventDefault()
  }
}

const chipClass = (selected: boolean) => [
  'rounded-full border px-3 py-1 text-xs transition',
  selected
    ? 'border-indigo-700 bg-indigo-700 font-semibold text-white'
    : 'border-slate-300 bg-white text-slate-700 hover:border-slate-400',
]
</script>

<template>
  <div
    role="group"
    aria-label="Dental referral details"
    class="space-y-4 rounded-lg border border-indigo-200 bg-indigo-50/40 p-4"
    @keydown="onKeyDown"
  >
    <div role="radiogroup" aria-label="Referred for">
      <span class="mb-1 block text-xs font-semibold text-slate-700">Referred for</span>
      <div class="flex flex-wrap gap-1.5">
        <button
          v-for="option in REFERRED_FOR"
          :key="option.value"
          type="button"
          role="radio"
          :aria-checked="draft.reason === option.value"
          :class="chipClass(draft.reason === option.value)"
          @click="set('reason', draft.reason === option.value ? '' : option.value)"
        >{{ option.label }}</button>
      </div>
    </div>
    <div v-if="draft.reason === OTHER">
      <label for="dental-referral-other" class="mb-1 block text-xs font-semibold text-slate-700">Referred for (other)</label>
      <input
        id="dental-referral-other"
        :value="draft.otherReason"
        :maxlength="REASON_MAX"
        placeholder="e.g. Orthodontic assessment"
        :class="inputClass"
        @input="set('otherReason', ($event.target as HTMLInputElement).value)"
      />
    </div>
    <div role="radiogroup" aria-label="Priority">
      <span class="mb-1 block text-xs font-semibold text-slate-700">Priority</span>
      <div class="flex flex-wrap gap-1.5">
        <button
          v-for="option in priorityOptions"
          :key="option.value"
          type="button"
          role="radio"
          :aria-checked="draft.priority === option.value"
          :class="chipClass(draft.priority === option.value)"
          @click="set('priority', draft.priority === option.value ? '' : option.value)"
        >{{ option.label }}</button>
      </div>
    </div>
    <div class="grid grid-cols-1 gap-4 md:grid-cols-2">
      <div>
        <label for="dental-referral-notes" class="mb-1 block text-xs font-semibold text-slate-700">Referral notes</label>
        <input
          id="dental-referral-notes"
          :value="draft.notes"
          :maxlength="NOTES_MAX"
          placeholder="e.g. Deep caries, needs restorative treatment"
          :class="inputClass"
          @input="set('notes', ($event.target as HTMLInputElement).value)"
        />
      </div>
      <div>
        <label for="dental-referral-facility" class="mb-1 block text-xs font-semibold text-slate-700">Recommended facility</label>
        <input
          id="dental-referral-facility"
          :value="draft.facility"
          :maxlength="FACILITY_MAX"
          placeholder="e.g. Provincial Dental Clinic"
          :class="inputClass"
          @input="set('facility', ($event.target as HTMLInputElement).value)"
        />
      </div>
    </div>
    <div class="flex flex-wrap gap-2">
      <Button
        colour="emerald"
        :title="submitLabel"
        :loading="isSaving"
        :disabled="!draft.reason"
        :onClick="() => onSubmit(draft)"
      />
      <Button colour="red" title="Cancel" :disabled="isSaving" :onClick="onCancel" />
    </div>
  </div>
</template>
