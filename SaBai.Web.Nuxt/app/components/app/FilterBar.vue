<script setup lang="ts">
/**
 * Toolbar of search and filters, attached to the top edge of the list it
 * filters (place it directly above the panel or table, no gap). Quieter than
 * the content: a grey strip, never a panel with a band header. The `count`
 * slot sits at the right end (e.g. "24 patients"). `standalone` gives it its
 * own bottom border, for a page-wide filter that is not on top of one list.
 * Inputs are transparent by default and would look grey here, so controls
 * inside get the card colour.
 */
const props = defineProps<{ standalone?: boolean }>()
</script>

<template>
  <div
    data-slot="filter-bar"
    class="flex flex-wrap items-center gap-2 border border-border bg-muted px-2 py-1.5 sm:px-3 [&_[data-slot=input]]:bg-card [&_[data-slot=native-select]]:bg-card [&_[data-slot=select-trigger]]:bg-card"
    :class="!props.standalone && 'border-b-0'"
  >
    <slot />
    <div v-if="$slots.count" class="ml-auto text-xs font-semibold text-muted-foreground tabular-nums touch:text-sm">
      <slot name="count" />
    </div>
  </div>
</template>
