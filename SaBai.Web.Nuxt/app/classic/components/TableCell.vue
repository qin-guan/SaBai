<script setup lang="ts">
interface TableCellProps {
  className?: string
}

/**
 * Table cell component rendering a `<td>` element with consistent padding and styling.
 * @slot default - The content to display within the table cell
 * @param {string} [className=""] - Additional CSS classes to apply to the cell
 *
 * @example
 * ```vue
 * <TableCell className="text-center">
 *   Patient Name
 * </TableCell>
 * ```
 */
withDefaults(defineProps<TableCellProps>(), { className: '' })
</script>

<template>
  <td :class="`px-3 py-3 sm:px-6 sm:py-4 whitespace-nowrap ${className}`"><slot /></td>
</template>
