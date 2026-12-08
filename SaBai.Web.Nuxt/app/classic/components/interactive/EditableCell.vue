<script setup lang="ts">
import RHFInput from './RHF/RHFInput.vue'
import RHFTextArea from './RHF/RHFTextArea.vue'
import type { RegisterOptions } from '~/classic/lib/form'

interface EditableCellProps {
  value: string | number | undefined
  name: string
  label?: string
  type: 'text' | 'number'
  isEditing: boolean
  registerOptions?: RegisterOptions
  /**
   * Edit long free-text fields (such as remarks) in a short, scrollable
   * `<textarea>` instead of a single-line input. When viewing, the value
   * still wraps fully within the table cell.
   */
  multiline?: boolean
  maxLength?: number
}

withDefaults(defineProps<EditableCellProps>(), {
  label: '',
  registerOptions: undefined,
  multiline: false,
  maxLength: undefined,
})
</script>

<template>
  <template v-if="isEditing">
    <RHFTextArea
      v-if="multiline"
      :name="name"
      :label="label"
      :rows="2"
      :registerOptions="registerOptions ?? {}"
      :maxLength="maxLength"
    />
    <RHFInput
      v-else
      :type="type"
      :name="name"
      :label="label"
      :registerOptions="registerOptions ?? {}"
      :maxLength="maxLength"
    />
  </template>
  <template v-else>{{ value }}</template>
</template>
