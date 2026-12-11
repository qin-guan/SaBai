<script setup lang="ts">
import { Toaster } from '@/components/ui/sonner'
import 'vue-sonner/style.css'
</script>

<template>
  <NuxtRouteAnnouncer />
  <QueryLoadingBar />
  <NuxtLayout>
    <NuxtPage />
  </NuxtLayout>
  <!--
    Mobile clinic use: swipe any direction to dismiss (defaults only follow the
    corner), and keep the close control on the reachable top-right.
  -->
  <Toaster
    position="bottom-right"
    close-button-position="top-right"
    :swipe-directions="['left', 'right', 'top', 'bottom']"
    rich-colors
    close-button
  />
</template>
