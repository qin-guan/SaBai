<script setup lang="ts">
import { PhArrowsSplit, PhClockCounterClockwise, PhPencilSimple, PhPlusMinus } from '@phosphor-icons/vue'
import { Button } from '@/components/ui/button'
import { DropdownMenuItem } from '@/components/ui/dropdown-menu'
import { TableCell, TableRow } from '@/components/ui/table'

/**
 * One batch in the stock list: where it is, what is on hand / reserved /
 * available (always with the unit), its expiry (flagged when past or close)
 * and status. "Log" opens what was dispensed from it; the "⋯" menu holds
 * edit, adjust and split.
 */
const props = defineProps<{
  item: MedicationStockRow
  /** The row above is the same brand: its name is shown quietly. */
  repeatedBrand?: boolean
}>()
const emit = defineEmits<{
  log: [item: MedicationStockRow]
  edit: [item: MedicationStockRow]
  adjust: [item: MedicationStockRow]
  split: [item: MedicationStockRow]
}>()

const unit = computed(() => props.item.unitOfMeasurement)
const canSplit = computed(() => props.item.availableQuantity > 0)
const expiry = computed(() => batchExpiryFlag(props.item))
const expiryText = computed(() => expiryNote(props.item.expiry))
const inactive = computed(() => props.item.stockStatus !== 'active')
/** Strength written in the remarks is shown beside the name (saved data is unchanged). */
const display = computed(() => stockMedicineDisplay(props.item.brandName, props.item.remarks))
const label = computed(() => `${props.item.brandName} at ${props.item.location}`)
</script>

<template>
  <TableRow :data-stock-id="item.id" :class="inactive && 'text-muted-foreground'">
    <TableCell data-stack="title" class="min-w-40 break-words whitespace-normal">
      <span :class="props.repeatedBrand ? 'md:font-normal md:text-muted-foreground' : 'font-semibold'">{{ display.name }}</span>
      <span class="font-normal text-muted-foreground md:hidden"> · {{ item.location }}</span>
      <!-- From tablet width the remarks sit under the brand, so the table fits without a Remarks column. -->
      <span
        v-if="display.remarks"
        class="line-clamp-2 text-xs font-normal text-muted-foreground max-md:hidden"
        :title="display.remarks"
        data-stock-remarks
      >{{ display.remarks }}</span>
    </TableCell>
    <TableCell data-label="Location" class="min-w-28 break-words whitespace-normal max-md:hidden!">
      {{ item.location }}
    </TableCell>
    <TableCell data-label="On hand" class="text-right whitespace-nowrap tabular-nums">
      {{ formatQuantity(item.quantity, unit) }}
    </TableCell>
    <TableCell data-label="Reserved" class="text-right whitespace-nowrap tabular-nums" :class="item.reservedQuantity === 0 && 'max-md:hidden!'">
      <template v-if="item.reservedQuantity > 0">
        {{ formatQuantity(item.reservedQuantity, unit) }}
      </template>
      <span v-else class="text-muted-foreground">
        <span aria-hidden="true">–</span><span class="sr-only">None reserved</span>
      </span>
    </TableCell>
    <TableCell data-label="Available" class="text-right font-semibold whitespace-nowrap tabular-nums">
      {{ formatQuantity(item.availableQuantity, unit) }}
    </TableCell>
    <TableCell data-label="Expiry" class="whitespace-nowrap tabular-nums">
      <span class="flex flex-wrap items-center gap-x-2 gap-y-0.5">
        <span class="whitespace-nowrap">{{ formatExpiryDate(item.expiry) }}</span>
        <StatusBadge v-if="expiry === 'expired'" tone="danger" :title="expiryText">
          Expired
        </StatusBadge>
        <StatusBadge v-else-if="expiry === 'soon'" tone="warning">
          {{ expiryText.replace('Expires ', '') }}
        </StatusBadge>
      </span>
    </TableCell>
    <TableCell data-label="Status">
      <StockStatusBadge :status="item.stockStatus" />
    </TableCell>
    <!-- Phones only (the stacked card); wider screens show the remarks under the brand. -->
    <TableCell data-label="Remarks" class="md:hidden" :class="!display.remarks && 'hidden!'">
      <span class="line-clamp-2 text-xs touch:text-sm" :title="display.remarks || undefined">{{ display.remarks }}</span>
    </TableCell>
    <TableCell data-stack="actions">
      <div class="flex justify-end gap-1">
        <!-- Ghost: the row's numbers are what is read here; the edits are in the "⋯" menu. -->
        <Button
          size="sm"
          variant="ghost"
          class="touch:h-11"
          :aria-label="`Dispensed log for ${label}`"
          data-stock-action="log"
          @click="emit('log', item)"
        >
          <PhClockCounterClockwise aria-hidden="true" /> Log
        </Button>
        <RowActionsMenu :label="`Manage ${label}`" data-stock-action="manage">
          <DropdownMenuItem class="touch:min-h-11 touch:text-sm" data-stock-action="edit" @select="emit('edit', item)">
            <PhPencilSimple aria-hidden="true" /> Edit details
          </DropdownMenuItem>
          <DropdownMenuItem class="touch:min-h-11 touch:text-sm" data-stock-action="adjust" @select="emit('adjust', item)">
            <PhPlusMinus aria-hidden="true" /> Adjust quantity
          </DropdownMenuItem>
          <DropdownMenuItem
            class="touch:min-h-11 touch:text-sm"
            :disabled="!canSplit"
            data-stock-action="split"
            @select="emit('split', item)"
          >
            <PhArrowsSplit aria-hidden="true" />
            <span class="flex flex-col">
              <span>Split batch</span>
              <span v-if="!canSplit" class="text-xs text-muted-foreground">All of it is reserved</span>
            </span>
          </DropdownMenuItem>
        </RowActionsMenu>
      </div>
    </TableCell>
  </TableRow>
</template>
