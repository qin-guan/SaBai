<script setup lang="ts">
import { useFieldArray, useFormContext } from '~/classic/lib/form'
import { inputClass, type DentalFormValues } from './dentalForm'

const { control, register } = useFormContext<DentalFormValues>()!
const { fields, append, remove } = useFieldArray({
  control,
  name: 'diagnoses',
})
</script>

<template>
  <div class="space-y-2">
    <div v-for="(field, index) in fields" :key="field.id" class="flex gap-2">
      <input
        :aria-label="`Diagnosis ${index + 1}`"
        placeholder="e.g. Dental caries"
        :class="inputClass"
        v-bind="register(`diagnoses.${index}.value`)"
      />
      <button
        type="button"
        class="rounded-md border border-slate-300 px-3 text-sm text-slate-600 hover:bg-slate-50"
        @click="remove(index)"
      >
        Remove
      </button>
    </div>
    <button
      type="button"
      class="rounded-md border border-indigo-900 bg-indigo-50 px-3 py-1.5 text-sm text-indigo-900 hover:bg-indigo-100"
      @click="append({ value: '' })"
    >
      Add Diagnosis +
    </button>
  </div>
</template>
