<script setup lang="ts">
import { computed, ref, useAttrs } from 'vue'
import IsRequiredStar from '~/classic/components/IsRequiredStar.vue'
import { useFormContext, type RegisterOptions } from '~/classic/lib/form'
import { useRHFRegister } from './useRHFRegister'

/**
 * **Important:** This component must be used within a `FormProvider` context.
 *
 * A form component that wraps an input element with React Hook Form integration.
 *
 * Other RHF input components that are available:
 * - `RHFRadio` for radio inputs
 * - `RHFTextArea` for text area inputs
 *
 * @param {string} name - The name of the form field for registration
 * @param {string} label - The label text displayed above the input
 * @param {boolean} [isRequired=false] - Whether the field is required for form submission
 * @param {string} [className=""] - Additional CSS classes to apply to the wrapper div
 * @param {RegisterOptions} [registerOptions={}] - Additional React Hook Form register options
 * @param {"text" | "email" | "password" | "number" | "date" | "time" | "checkbox" | "color"} type - The HTML input type, use RHFRadio for radio input, and Button type="submit" for submit buttons
 * @param {HTMLInputElement} [attrs] - Additional HTML input element attributes (they fall through to the `<input>`)
 *
 * @example
 * ```vue
 * <RHFInput
 *   name="email"
 *   label="Email Address"
 *   type="email"
 *   :isRequired="true"
 * />
 * ```
 */
defineOptions({ inheritAttrs: false })

const props = withDefaults(
  defineProps<{
    digitsOnly?: boolean
    name: string
    label: string
    isRequired?: boolean
    className?: string
    registerOptions?: RegisterOptions
    type: 'text' | 'email' | 'password' | 'number' | 'date' | 'time' | 'color' | 'checkbox'
    onKeyDown?: (event: KeyboardEvent) => void
    onPaste?: (event: ClipboardEvent) => void
  }>(),
  {
    isRequired: false,
    className: '',
    registerOptions: () => ({}),
    onKeyDown: undefined,
    onPaste: undefined,
  },
)

const attrs = useAttrs()

const registerProps = useRHFRegister(
  () => props.name,
  () => props.label,
  () => props.isRequired,
  () => ({ ...props.registerOptions, ...(props.digitsOnly ? { pattern: { value: /^[0-9]*$/, message: 'Use numbers only. Leave it blank if unknown.' } } : {}) }),
)

const { formState } = useFormContext()
const fieldError = computed(() => formState?.errors?.[props.name])

const isCheckbox = computed(() => props.type === 'checkbox')
const isNumber = computed(() => props.type === 'number')

// For numeric inputs, block the exponent characters that <input type="number">
// accepts but that we don't want ("e"/"E") on keydown.
const blockedNumberKeys = ['e', 'E']

// `@keydown` / `@paste` listeners arrive as attrs, `:onKeyDown` / `:onPaste` as props.
const userKeyDown = (event: KeyboardEvent) => {
  props.onKeyDown?.(event)
  ;(attrs.onKeydown as ((event: KeyboardEvent) => void) | undefined)?.(event)
}
const userPaste = (event: ClipboardEvent) => {
  props.onPaste?.(event)
  ;(attrs.onPaste as ((event: ClipboardEvent) => void) | undefined)?.(event)
}

const handleNumberKeyDown = (event: KeyboardEvent) => {
  if (blockedNumberKeys.includes(event.key)) {
    event.preventDefault()
  }
  userKeyDown(event)
}

const handleNumberPaste = (event: ClipboardEvent) => {
  const pastedText = event.clipboardData?.getData('text') ?? ''
  if (/[eE]/.test(pastedText)) {
    event.preventDefault()
  }
  userPaste(event)
}

const digitsWarning = ref(false)
function inputProps() {
  const registered = { ...registerProps(), ...inputAttrs.value }
  if (!props.digitsOnly) return registered
  return {
    ...registered,
    inputmode: 'numeric' as const,
    onInput: (event: Event) => {
      const input = event.target as HTMLInputElement
      digitsWarning.value = /[^0-9]/.test(input.value)
      input.value = input.value.replace(/[^0-9]/g, '')
      registered.onInput?.(event)
    },
  }
}

// Kept as one string so the rendered `class` is character for character React's.
const checkboxLabelClass = computed(() => {
  const base = `grid grid-cols-[1fr_auto] items-center gap-4 py-3 px-3 rounded-md hover:bg-gray-50 transition cursor-pointer ${props.className}`
  return attrs.class ? [base, attrs.class] : base
})

/** The additional native attributes (everything React spreads as `...props`). */
const inputAttrs = computed(() => {
  const { class: _class, onKeydown: _onKeydown, onPaste: _onPaste, ...rest } = attrs
  return rest
})
</script>

<template>
  <label
    v-if="isCheckbox"
    :for="name"
    :class="checkboxLabelClass"
  >
    <span class="text-sm font-semibold text-gray-800 justify-self-start">{{ label }}<IsRequiredStar :isRequired="isRequired" /></span>

    <input
      :id="name"
      type="checkbox"
      v-bind="{ ...registerProps(), ...inputAttrs }"
      class="h-4 w-4 accent-blue-500 cursor-pointer border-gray-300 rounded justify-self-end focus:ring-2 focus:ring-blue-400"
      @keydown="userKeyDown"
      @paste="userPaste"
    />
  </label>

  <div v-else :class="['flex flex-col gap-2', className, attrs.class]">
    <label :for="name">{{ label }}<IsRequiredStar :isRequired="isRequired" /></label>

    <input
      :id="name"
      :type="type"
      v-bind="inputProps()"
      :class="[
        'border border-gray-300 rounded bg-white px-3 py-2 placeholder:text-slate-400 transition focus:outline-none focus:ring-2 focus:ring-blue-400 focus:border-blue-400',
        fieldError && 'border-red-400 focus:ring-red-300 focus:border-red-400',
        type === 'color' && 'h-10',
      ]"
      @keydown="isNumber ? handleNumberKeyDown($event) : userKeyDown($event)"
      @paste="isNumber ? handleNumberPaste($event) : userPaste($event)"
    />

    <p v-if="digitsWarning" class="text-sm text-red-400" role="status">Use numbers only. Leave it blank if unknown.</p>
    <p v-if="fieldError" class="mt-1 text-sm text-red-400">
      {{ fieldError.message?.toString() }}
    </p>
  </div>
</template>
