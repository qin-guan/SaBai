<script setup lang="ts">
// `Accordion.tsx` only exports `AccordionSection`; this is the same component
// under the file's own name.
import AccordionSection from './AccordionSection.vue'

withDefaults(
  defineProps<{
    title: string
    defaultOpen?: boolean
  }>(),
  { defaultOpen: false },
)
</script>

<template>
  <AccordionSection :title="title" :default-open="defaultOpen">
    <slot />
  </AccordionSection>
</template>
