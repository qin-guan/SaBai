<script setup lang="ts">
/**
 * Label/value row for a description list (`<dl>`) on the referral details page.
 * Stacks on narrow screens and sits side by side from `sm` up.
 */
defineProps<{ label: string }>()
</script>

<template>
  <div class="grid grid-cols-1 gap-1 py-4 sm:grid-cols-[12rem_1fr] sm:gap-4">
    <dt class="text-sm font-medium text-slate-500">{{ label }}</dt>
    <dd class="text-sm text-slate-900"><slot /></dd>
  </div>
</template>
