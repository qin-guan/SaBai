<script setup lang="ts">
defineProps<{ isRequired: boolean }>()
</script>

<template>
  <span v-if="isRequired" class="text-red-500">*</span>
</template>
