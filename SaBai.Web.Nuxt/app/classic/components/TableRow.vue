<script setup lang="ts">
interface TableRowProps {
  className?: string
  onClick?: () => void
}

/**
 * Table row component rendering a `<tr>` element with hover effects and optional click handling.
 *
 * @slot default - The table cells or other content to display within the row
 * @param {string} [className=""] - Additional CSS classes to apply to the row
 * @param {() => void} [onClick] - Optional click handler function for interactive rows
 *
 * @example
 * ```vue
 * <TableRow :onClick="() => navigate(`/patient/${id}`)">
 *   <TableCell>John Doe</TableCell>
 *   <TableCell>25</TableCell>
 * </TableRow>
 * ```
 */
withDefaults(defineProps<TableRowProps>(), { className: '', onClick: undefined })
</script>

<template>
  <tr :class="`hover:bg-slate-50 transition-colors ${className}`" @click="onClick"><slot /></tr>
</template>
