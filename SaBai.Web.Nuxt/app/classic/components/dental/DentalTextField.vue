<script setup lang="ts">
import { useFormContext } from '~/classic/lib/form'
import { inputClass } from './dentalForm'

withDefaults(
  defineProps<{
    name: string
    label?: string
    placeholder?: string
    type?: 'text' | 'date'
  }>(),
  { label: undefined, placeholder: undefined, type: 'text' },
)

const { register } = useFormContext()!
</script>

<template>
  <div>
    <label v-if="label" :for="`dental-${name}`" class="mb-1 block text-xs font-semibold text-slate-700">{{ label }}</label>
    <input
      :id="`dental-${name}`"
      :type="type"
      :placeholder="placeholder"
      :aria-label="label ? undefined : placeholder"
      :class="inputClass"
      v-bind="register(name)"
    />
  </div>
</template>
