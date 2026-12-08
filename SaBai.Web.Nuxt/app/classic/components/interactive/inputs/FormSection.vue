<script setup lang="ts">
/**
 * A titled, card-style grouping for a set of related form fields. Gives long
 * forms clear visual sections instead of one long scattered list.
 */
defineProps<{
  title: string
  description?: string
}>()
</script>

<template>
  <section class="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
    <div class="mb-4 border-b border-slate-100 pb-3">
      <h3 class="text-base font-semibold text-slate-900">{{ title }}</h3>
      <p v-if="description" class="mt-1 text-sm text-slate-500">{{ description }}</p>
    </div>
    <slot />
  </section>
</template>
