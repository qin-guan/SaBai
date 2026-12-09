<script setup lang="ts">
/**
 * Sending and reading clinic broadcasts moved into the chat window (app bar).
 * Old links, bookmarks and push notifications that open this page land in it.
 */
await navigateTo({ path: paths.home(), query: { chat: 'general' } }, { replace: true })
</script>

<template>
  <div />
</template>
