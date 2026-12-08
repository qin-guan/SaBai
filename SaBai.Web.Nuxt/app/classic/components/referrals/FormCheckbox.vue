<script setup lang="ts">
import { useFormContext } from '~/classic/lib/form'

/**
 * **Important:** This component must be used within a `FormProvider` context.
 *
 * Checkbox with its label to the right, for the referral details sections.
 * Greyed out when disabled.
 * @param describedBy - id of an element describing the checkbox, e.g. a
 * tooltip explaining why it is disabled.
 */
withDefaults(
  defineProps<{
    name: string
    label: string
    disabled?: boolean
    describedBy?: string
  }>(),
  { disabled: false, describedBy: undefined },
)

const { register } = useFormContext()!
</script>

<template>
  <label
    :class="[
      'inline-flex items-center gap-3 text-sm font-medium',
      disabled ? 'cursor-not-allowed text-slate-400' : 'cursor-pointer',
    ]"
  >
    <input
      type="checkbox"
      :disabled="disabled"
      :aria-describedby="describedBy"
      class="h-4 w-4 cursor-pointer rounded border-gray-300 accent-blue-500 focus:ring-2 focus:ring-blue-400 disabled:cursor-not-allowed disabled:opacity-50"
      v-bind="register(name)"
    />{{ label }}
  </label>
</template>
