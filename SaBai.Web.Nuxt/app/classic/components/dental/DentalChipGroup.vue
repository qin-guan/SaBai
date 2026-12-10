<script setup lang="ts">
import { Controller, useFormContext } from '~/classic/lib/form'
import type { Option } from './dentalOptions'

/** A row of pill buttons; clicking the selected pill clears the answer. */
defineProps<{
  name: string
  label?: string
  options: readonly Option[]
}>()

const { control } = useFormContext()!
</script>

<template>
  <Controller v-slot="{ field }" :name="name" :control="control">
    <div role="radiogroup" :aria-label="label ?? name" class="min-w-0">
      <label v-if="label" class="mb-1 block text-xs font-semibold text-slate-700">{{ label }}</label>
      <div class="flex flex-wrap gap-1.5">
        <button
          v-for="option in options"
          :key="option.value"
          type="button"
          role="radio"
          :aria-checked="field.value === option.value"
          :class="[
            'max-w-full rounded-full border px-3 py-1 text-left text-xs transition',
            field.value === option.value
              ? 'border-indigo-700 bg-indigo-700 font-semibold text-white'
              : 'border-slate-300 bg-white text-slate-700 hover:border-slate-400',
          ]"
          @click="field.onChange(field.value === option.value ? '' : option.value)"
        >{{ option.label }}</button>
      </div>
    </div>
  </Controller>
</template>
