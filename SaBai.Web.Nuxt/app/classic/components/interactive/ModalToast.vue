<script setup lang="ts">
import { onUnmounted } from 'vue'
import toast, { Toaster } from '~/classic/lib/toast'

onUnmounted(() => {
  toast.removeAll('modal')
})
</script>

<template>
  <Toaster toaster-id="modal" />
</template>
