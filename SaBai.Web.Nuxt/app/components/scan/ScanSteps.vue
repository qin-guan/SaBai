<script setup lang="ts">
import { PhCheck } from '@phosphor-icons/vue'

/** Where the front desk is in the scan: capture → confirm patient → start visit. */
const props = defineProps<{ current: 1 | 2 | 3 }>()
const steps = ['Capture', 'Confirm patient', 'Start visit'] as const
</script>

<template>
  <ol class="flex flex-wrap items-center gap-2" aria-label="Scan steps">
    <li
      v-for="(label, index) in steps"
      :key="label"
      class="inline-flex min-h-8 items-center gap-1 rounded-full border px-3 text-xs font-semibold touch:text-sm"
      :class="index + 1 < props.current
        ? 'border-success/30 bg-success-subtle text-success'
        : index + 1 === props.current
          ? 'border-brand-hover bg-brand text-brand-foreground'
          : 'border-border bg-card text-muted-foreground'"
      :aria-current="index + 1 === props.current ? 'step' : undefined"
    >
      {{ index + 1 }} · {{ label }}
      <PhCheck v-if="index + 1 < props.current" weight="bold" class="size-3.5" aria-hidden="true" />
      <span v-if="index + 1 < props.current" class="sr-only">(done)</span>
    </li>
  </ol>
</template>
