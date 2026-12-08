<script setup lang="ts">
import { computed, nextTick, useId, useTemplateRef, watch } from 'vue'
import { REGISTRATION_REMARKS_MAX_LENGTH } from '~/classic/lib/constants/registration'

/**
 * Optional free-text remarks captured at registration / check-in and stored
 * on the visit. Used by the returning-patient and link-existing visit flows
 * (the new-patient form uses `RHFTextArea` with the same limit).
 */
const props = withDefaults(
  defineProps<{
    value: string
    onChange: (value: string) => void
    disabled?: boolean
  }>(),
  { disabled: false },
)

const id = useId()
const tooLong = computed(() => props.value.trim().length > REGISTRATION_REMARKS_MAX_LENGTH)

// A controlled textarea as React renders it: the value is set as a property
// (Vue's `:value` would also write a `value` attribute) and `defaultValue`
// (the text content) follows it.
const textareaRef = useTemplateRef<HTMLTextAreaElement>('textarea')
function syncValue() {
  const textarea = textareaRef.value
  if (!textarea) return
  if (textarea.value !== props.value) textarea.value = props.value
  if (textarea.defaultValue !== props.value) textarea.defaultValue = props.value
}
watch([textareaRef, () => props.value], syncValue, { flush: 'post' })

function onInput(event: Event) {
  props.onChange((event.target as HTMLTextAreaElement).value)
  // Show what the state holds if the change was not taken.
  void nextTick(syncValue)
}
</script>

<template>
  <div class="block space-y-1">
    <label :for="id" class="text-sm font-medium text-slate-700">Registration Remarks</label>
    <textarea
      :id="id"
      ref="textarea"
      :disabled="disabled"
      rows="3"
      :aria-invalid="tooLong"
      class="w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-900 shadow-sm focus:border-emerald-500 focus:outline-none focus:ring-1 focus:ring-emerald-500 disabled:bg-slate-100"
      placeholder="Optional notes from registration"
      @input="onInput"
    />
    <p :class="`text-xs ${tooLong ? 'text-red-500' : 'text-slate-500'}`" :role="tooLong ? 'alert' : undefined">{{
      tooLong
        ? `Registration Remarks must be at most ${REGISTRATION_REMARKS_MAX_LENGTH} characters.`
        : `${value.trim().length}/${REGISTRATION_REMARKS_MAX_LENGTH}`
    }}</p>
  </div>
</template>
