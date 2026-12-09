<script setup lang="ts">
/**
 * Toolbar of search and filters, attached to the top edge of the list it
 * filters (place it directly above the panel or table, no gap). Quieter than
 * the content: a grey strip, never a panel with a band header. The `count`
 * slot sits at the right end (e.g. "24 patients").
 */
</script>

<template>
  <div
    data-slot="filter-bar"
    class="flex flex-wrap items-center gap-2 border border-b-0 border-border bg-muted px-2 py-1.5 sm:px-3"
  >
    <slot />
    <div v-if="$slots.count" class="ml-auto text-xs font-semibold text-muted-foreground tabular-nums touch:text-sm">
      <slot name="count" />
    </div>
  </div>
</template>
