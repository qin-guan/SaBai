<script setup lang="ts">
import Breadcrumbs, { type BreadcrumbItem } from '~/classic/components/Breadcrumbs.vue'

interface PageHeaderProps {
  breadcrumbs: BreadcrumbItem[]
  title: string
  description: string
}

defineProps<PageHeaderProps>()

defineSlots<{
  /** The React `actions` prop. */
  actions?: () => unknown
}>()
</script>

<template>
  <div class="w-full mx-auto">
    <Breadcrumbs :items="breadcrumbs" />
    <div class="flex flex-wrap justify-between items-center gap-4 mb-8">
      <div>
        <h1 class="text-3xl font-bold text-slate-900">{{ title }}</h1>
        <p class="mt-2 text-slate-600">{{ description }}</p>
      </div>
      <slot name="actions" />
    </div>
  </div>
</template>
