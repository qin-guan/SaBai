<script setup lang="ts">
defineOptions({ inheritAttrs: false })
defineProps<{ className?: string }>()
</script>

<template>
  <div :class="['h-9 w-9 p-1 rounded-md bg-secondary-800', className, $attrs.class]">
    <img
      alt="Logo"
      loading="lazy"
      width="32"
      height="32"
      decoding="async"
      data-nimg="1"
      style="color: transparent"
      src="/favicon.ico"
    >
  </div>
</template>
