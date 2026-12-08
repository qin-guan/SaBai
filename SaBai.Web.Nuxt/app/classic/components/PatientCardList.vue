<script setup lang="ts">
/**
 * Stacked list of patient cards, shown on small screens (e.g mobile) in place of a table.
 * Hidden from the `md` breakpoint up.
 */
</script>

<template>
  <ul class="divide-y divide-slate-200 md:hidden"><slot /></ul>
</template>
