<script setup lang="ts">
import { computed, useAttrs } from 'vue'
import IsRequiredStar from '~/classic/components/IsRequiredStar.vue'
import { useFormContext, type RegisterOptions } from '~/classic/lib/form'
import { useRHFRegister } from './useRHFRegister'

/**
 * **Important:** This component must be used within a `FormProvider` context.
 *
 * A form component that wraps a textarea element with React Hook Form integration.
 *
 * @param {string} name - The field name for form registration
 * @param {string} label - The label text displayed above the textarea
 * @param {boolean} [isRequired=false] - Whether the field is required for form validation
 * @param {string} [className=""] - Additional CSS classes to apply to the wrapper div
 * @param {RegisterOptions} [registerOptions={}] - React Hook Form register options for validation rules
 * @param {HTMLTextAreaElement} [attrs] - Standard HTML textarea attributes (they fall through to the `<textarea>`)
 *
 * @example
 * ```vue
 * <RHFTextArea
 *   name="description"
 *   label="Description"
 *   :isRequired="true"
 * />
 * ```
 */
defineOptions({ inheritAttrs: false })

const props = withDefaults(
  defineProps<{
    name: string
    label: string
    isRequired?: boolean
    className?: string
    registerOptions?: RegisterOptions
  }>(),
  {
    isRequired: false,
    className: '',
    registerOptions: () => ({}),
  },
)

const attrs = useAttrs()

const registerProps = useRHFRegister(
  () => props.name,
  () => props.label,
  () => props.isRequired,
  () => props.registerOptions,
)

const { formState } = useFormContext()
const fieldError = computed(() => formState?.errors[props.name])

/** The additional native attributes (everything React spreads as `...props`). */
const textAreaAttrs = computed(() => {
  const { class: _class, ...rest } = attrs
  return rest
})
</script>

<template>
  <div :class="['flex flex-col gap-2', className, attrs.class]">
    <label :for="name">{{ label }}<IsRequiredStar :isRequired="isRequired" /></label>
    <textarea
      :id="name"
      :class="[
        'border border-gray-300 rounded bg-white px-3 py-2 transition focus:outline-none focus:ring-2 focus:ring-blue-400 focus:border-blue-400',
        fieldError && 'border-red-400 focus:ring-red-300 focus:border-red-400',
      ]"
      v-bind="{ ...registerProps(), ...textAreaAttrs }"
    />
    <p class="min-h-6 text-red-400">{{ fieldError ? fieldError.message?.toString() : '' }}</p>
  </div>
</template>
