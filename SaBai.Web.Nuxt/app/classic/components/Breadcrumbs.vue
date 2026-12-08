<script lang="ts">
export interface BreadcrumbItem {
  label: string
  href?: string
}
</script>

<script setup lang="ts">
interface BreadcrumbsProps {
  items: BreadcrumbItem[]
}

defineProps<BreadcrumbsProps>()
</script>

<template>
  <nav class="flex items-center gap-2 text-sm mb-6">
    <div v-for="(item, index) in items" :key="index" class="flex items-center gap-2">
      <NuxtLink
        v-if="item.href"
        :to="item.href"
        class="text-slate-500 hover:text-slate-700 transition-colors"
      >{{ item.label }}</NuxtLink>
      <span v-else class="text-slate-900 font-medium">{{ item.label }}</span>
      <svg
        v-if="index < items.length - 1"
        class="h-4 w-4 text-slate-400"
        fill="none"
        viewBox="0 0 24 24"
        stroke-width="1.5"
        stroke="currentColor"
      >
        <path stroke-linecap="round" stroke-linejoin="round" d="M8.25 4.5l7.5 7.5-7.5 7.5" />
      </svg>
    </div>
  </nav>
</template>
