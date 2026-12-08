<script setup lang="ts">
interface TableHeaderProps {
  headers: string[]
  className?: string
}

/**
 * Table header component rendering a `<thead>` element with header cells.
 *
 * @param {string[]} headers - Array of header text strings to display as column headers
 * @param {string} [className=""] - Additional CSS classes to apply to the thead element
 *
 * @example
 * ```vue
 * <TableHeader
 *   :headers="['Name', 'Age', 'Status']"
 *   className="border-b"
 * />
 * ```
 */
withDefaults(defineProps<TableHeaderProps>(), { className: '' })
</script>

<template>
  <thead :class="`bg-slate-50 ${className}`">
    <tr>
      <th
        v-for="(header, index) in headers"
        :key="index"
        class="px-3 py-3 sm:px-6 text-left text-xs font-medium text-slate-500 uppercase tracking-wider"
      >{{ header }}</th>
    </tr>
  </thead>
</template>
