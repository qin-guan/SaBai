<script setup lang="ts">
/** Old design, no sidebar (the sign-in page): the page and the toaster, as `_app` renders them. */
import { useClassicDesign } from '~/classic/composables/useClassicDesign'
import { Toaster } from '~/classic/lib/toast'

useClassicDesign()
</script>

<template>
  <slot />
  <Toaster />
</template>
