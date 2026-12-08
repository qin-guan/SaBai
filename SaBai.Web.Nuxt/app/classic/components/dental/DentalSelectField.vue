<script setup lang="ts">
import { useFormContext } from '~/classic/lib/form'
import { inputClass } from './dentalForm'
import type { Option } from './dentalOptions'

defineProps<{
  name: string
  label: string
  options: readonly Option[]
}>()

const { register } = useFormContext()!
</script>

<template>
  <div>
    <label :for="`dental-${name}`" class="mb-1 block text-xs font-semibold text-slate-700">{{ label }}</label>
    <select :id="`dental-${name}`" :class="inputClass" v-bind="register(name)">
      <option value="">Select...</option>
      <option v-for="option in options" :key="option.value" :value="option.value">{{ option.label }}</option>
    </select>
  </div>
</template>
