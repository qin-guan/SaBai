<script setup lang="ts">
import { computed } from 'vue'
import { SECTIONS } from './dentalForm'

/** One numbered section card of the dental form (`Card` in DentalForm.tsx). */
const props = defineProps<{ index: number }>()

const section = computed(() => SECTIONS[props.index]!)
</script>

<template>
  <section
    :id="section.id"
    :aria-labelledby="`${section.id}-title`"
    class="scroll-mt-24 rounded-xl border border-slate-200 bg-white p-5 shadow-sm"
  >
    <h2
      :id="`${section.id}-title`"
      class="mb-4 flex items-center gap-2 text-base font-semibold text-slate-900"
    >
      <span class="flex h-6 w-6 items-center justify-center rounded-full bg-indigo-900 text-xs text-white">{{ index + 1 }}</span>{{ section.title }}</h2>
    <slot />
  </section>
</template>
