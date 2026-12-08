<script setup lang="ts" generic="T extends RadioValue">
import { computed, useId } from 'vue'
import IsRequiredStar from '~/classic/components/IsRequiredStar.vue'
import { FaCheck } from '~/classic/icons'
import { Controller, useFormContext } from '~/classic/lib/form'
import type { RadioOption, RadioValue } from './types'

/**
 * **Important:** This component must be used within a `FormProvider` context.
 *
 * A form component that wraps a radio element with React Hook Form integration.
 *
 * Renders a set of radio button options in a responsive grid layout. The component
 * manages form state through React Hook Form's `Controller` and displays visual
 * feedback for selected options.
 *
 * The selected option's `value` is stored in form state unchanged, so options can
 * hold booleans or enum members directly (no string round-tripping). An unanswered
 * field holds `null`.
 *
 * @param {string} name - The field name for form control registration
 * @param {string} label - The label text displayed above the radio group
 * @param {Array<{value: T, label: string}>} radioOptions - Array of radio button options with value and label
 * @param {boolean} [isRequired=false] - Whether the field is required; shows validation error if true
 * @param {string} [className=""] - Additional CSS classes to apply to the container
 * @param {number} [numberOfColumns] - Number of grid columns for the radio options. If undefined, defaults to responsive grid (2 cols, 3 md, 4 lg)
 * @param {boolean} [inline=false] - Lay options out in a wrapping row with an even gap instead of a grid. Ignores numberOfColumns.
 *
 * @example
 * ```vue
 * <RHFRadio
 *   name="gender"
 *   label="Gender"
 *   :radioOptions="[
 *     { value: 'male', label: 'Male' },
 *     { value: 'female', label: 'Female' },
 *   ]"
 *   :isRequired="true"
 * />
 * ```
 */
const props = withDefaults(
  defineProps<{
    name: string
    label: string
    radioOptions: readonly RadioOption<T>[]
    isRequired?: boolean
    className?: string
    numberOfColumns?: number
    inline?: boolean
  }>(),
  {
    isRequired: false,
    className: '',
    numberOfColumns: undefined,
    inline: false,
  },
)

const { control, formState } = useFormContext()
const fieldError = computed(() => formState?.errors[props.name])
const labelId = useId()
</script>

<template>
  <div :class="className">
    <label :id="labelId">{{ label }}<IsRequiredStar :isRequired="isRequired" /></label>
    <div
      role="radiogroup"
      :aria-labelledby="labelId"
      :class="[
        'gap-2 p-1',
        inline ? 'flex flex-wrap' : 'grid',
        !inline && !numberOfColumns && 'grid-cols-2 md:grid-cols-3 lg:grid-cols-4',
        fieldError ? 'border border-red-400 rounded' : '',
      ]"
      :style="
        !inline && numberOfColumns
          ? {
              gridTemplateColumns: `repeat(${numberOfColumns}, minmax(0, 1fr))`,
            }
          : undefined
      "
    >
      <!--
        Not `required`: RHF treats a `false` value as missing, which
        would reject a "No" answer on boolean fields.
      -->
      <Controller
        v-slot="{ field }"
        :name="name"
        :control="control"
        :defaultValue="null"
        :rules="{
          validate: isRequired
            ? (selected: unknown) => selected != null || `Missing ${label}!`
            : undefined,
        }"
      >
        <button
          v-for="option in radioOptions"
          :key="String(option.value)"
          type="button"
          role="radio"
          :aria-checked="field.value === option.value"
          :class="[
            'flex items-center gap-2 px-4 py-2 border border-gray-300 w-fit rounded hover:cursor-pointer hover:shadow focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-400',
            field.value === option.value
              ? 'border-blue-500 bg-blue-100 font-semibold'
              : 'bg-gray-50 text-gray-500',
          ]"
          @click="field.onChange(option.value)"
        >
          <FaCheck v-if="field.value === option.value" class="w-3 h-3" aria-hidden="true" />
          <span v-else class="w-3 h-3" aria-hidden="true" />
          <span>{{ option.label }}</span>
        </button>
      </Controller>
    </div>
    <p class="min-h-6 text-red-400">{{ fieldError ? fieldError.message?.toString() : '' }}</p>
  </div>
</template>
