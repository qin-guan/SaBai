<script setup lang="ts">
import SabaiLogo from './SabaiLogo.vue'

defineOptions({ inheritAttrs: false })
defineProps<{
  className?: string
  textClassName?: string
}>()
</script>

<template>
  <div :class="['flex flex-row h-min items-center gap-2', className, $attrs.class]">
    <SabaiLogo />
    <span :class="['text-2xl font-extrabold text-neutral-100', textClassName]">Project Sa'bai</span>
  </div>
</template>
