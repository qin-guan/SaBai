<script setup lang="ts">
import { useId } from 'vue'

/** One day of `ReferralRunsView` (a local component of ReferralRunsView.tsx). */
defineProps<{ title: string }>()

const headingId = useId()
</script>

<template>
  <section :aria-labelledby="headingId">
    <h2
      :id="headingId"
      class="border-b border-slate-200 bg-slate-50 px-4 py-3 text-lg font-semibold text-slate-900"
    >{{ title }}</h2>
    <slot />
  </section>
</template>
