<script setup lang="ts">
import { syncSelectValue } from '~/classic/components/referrals/controlledSelect'
import { computed, useId } from 'vue'
import IsRequiredStar from '~/classic/components/IsRequiredStar.vue'
import { FaChevronDown } from '~/classic/icons'
import {
  Controller,
  useFormContext,
  type ControllerRenderProps,
} from '~/classic/lib/form'
import type { DropdownOption } from './types'

/**
 * **Important:** This component must be used within a `FormProvider` context.
 *
 * A form component that wraps a native `<select>` element with React Hook Form integration.
 *
 * Using the native element means the option list is rendered by the browser, so it is
 * never clipped by modals or scroll containers, and keyboard navigation works out of the box.
 *
 * @param {string} name - The name of the form field for registration
 * @param {string} [label] - The label text displayed above the dropdown
 * @param {DropdownOption[]} dropdownOptions - Array of options with label and value properties
 * @param {boolean} [isRequired=false] - Whether the field is required for form submission
 * @param {string} [className=""] - Additional CSS classes to apply to the wrapper div
 * @param {string} [placeholder="Select an option"] - Placeholder text shown when no option is selected
 *
 * @example
 * ```vue
 * <RHFDropdown
 *   name="category"
 *   label="Category"
 *   :dropdownOptions="[
 *     { label: 'Option 1', value: 'opt1' },
 *     { label: 'Option 2', value: 'opt2' },
 *   ]"
 *   :isRequired="true"
 *   placeholder="Choose a category"
 * />
 * ```
 */
const props = withDefaults(
  defineProps<{
    name: string
    label?: string
    dropdownOptions: DropdownOption[]
    isRequired?: boolean
    className?: string
    placeholder?: string
  }>(),
  {
    label: undefined,
    isRequired: false,
    className: '',
    placeholder: 'Select an option',
  },
)

const formContext = useFormContext()
// A form can render the same field name more than once, so the name alone
// can't be the id that links the label to the select.
const id = useId()

if (!formContext) {
  throw new Error('RHFDropdown must be used within a FormProvider context')
}

const { control, formState } = formContext
const fieldError = computed(() => formState?.errors[props.name])

/**
 * React keeps a controlled `<select>` on its `value` after every render (also
 * when the options arrive later than the value). Vue calls a function ref
 * after each patch of the element and its options, so the same is done here;
 * a `:value` binding would also add a `value` attribute React does not render.
 */
const bindSelect = (
  element: HTMLSelectElement | null,
  field: ControllerRenderProps,
) => {
  field.ref(element)
  // The matching option, or the first enabled one when none matches (as React).
  syncSelectValue(element, field.value ?? '')
}
</script>

<template>
  <div :class="['flex flex-col gap-2', className]">
    <label :for="id">{{ label }}<IsRequiredStar :isRequired="isRequired" /></label>
    <div class="relative">
      <Controller
        v-slot="{ field }"
        :name="name"
        :control="control"
        defaultValue=""
        :rules="{
          required: isRequired ? `Missing ${label}!` : false,
        }"
      >
        <select
          :id="id"
          :ref="(element) => bindSelect(element as HTMLSelectElement | null, field)"
          :name="name"
          :aria-invalid="!!fieldError"
          :class="[
            'w-full cursor-pointer appearance-none truncate rounded border bg-white py-2 pl-4 pr-10 transition focus:outline-none focus:ring-2',
            fieldError
              ? 'border-red-400 focus:border-red-400 focus:ring-red-300'
              : 'border-gray-300 hover:border-gray-400 focus:border-blue-400 focus:ring-blue-400',
            !field.value && 'text-gray-500',
          ]"
          @change="field.onChange(($event.target as HTMLSelectElement).value)"
          @blur="field.onBlur"
        >
          <!-- Only shown until a choice is made, so it can't be picked as a value. -->
          <option v-if="!field.value" value="" disabled>{{ placeholder }}</option>
          <option
            v-for="option in dropdownOptions"
            :key="option.value"
            :value="option.value"
            :disabled="option.disabled"
            class="text-gray-900"
          >{{ option.label }}</option>
        </select>
      </Controller>
      <FaChevronDown
        aria-hidden="true"
        class="pointer-events-none absolute right-4 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-600"
      />
    </div>
    <p v-if="fieldError" class="min-h-6 text-red-400">{{ fieldError.message?.toString() }}</p>
  </div>
</template>
