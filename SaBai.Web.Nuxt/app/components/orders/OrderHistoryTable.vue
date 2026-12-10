<script setup lang="ts">
import { PhArrowsLeftRight, PhCheck, PhPencilSimple, PhTrash, PhX } from '@phosphor-icons/vue'
import { Button } from '@/components/ui/button'
import { DropdownMenuItem } from '@/components/ui/dropdown-menu'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import type { MedicationOrder } from '~/offline/mutations/medication'

/**
 * The order log: dispensed and cancelled orders (read-only; a cancelled one
 * can be deleted by the doctor roles, from the row's "⋯" menu) and, in "All
 * orders", pending ones with the same actions as in the queue.
 */
const props = withDefaults(defineProps<{
  orders: readonly MedicationOrder[]
  /** The doctor roles may delete a cancelled order. */
  canDelete: boolean
  dispensing: ReadonlySet<string>
  /** Pharmacy roles can tick "Prepared" on pending orders. */
  canPrepare?: boolean
  /** Patient names by order id, for the pending orders the queue knows. */
  patientNames?: ReadonlyMap<string, string>
  /** Heading of the batches column ("Dispensed from" when only dispensed orders are listed). */
  batchesLabel?: string
  /**
   * Whether to show the actions column; by default when one of `orders` has an
   * action. Set it when `orders` is one page of a longer list, so the column
   * does not appear only once a later page is shown.
   */
  hasActions?: boolean
}>(), { hasActions: undefined })
const emit = defineEmits<{
  dispense: [order: MedicationOrder]
  change: [order: MedicationOrder]
  cancel: [order: MedicationOrder]
  changeBatch: [order: MedicationOrder]
  prepare: [order: MedicationOrder, prepared: boolean]
  delete: [order: MedicationOrder]
}>()

const hasActions = computed(() => props.hasActions ?? props.orders.some(o => o.status === 'PENDING' || (o.status === 'CANCELLED' && props.canDelete)))
</script>

<template>
  <Table class="grid-table stack-table">
    <TableHeader>
      <TableRow>
        <TableHead>Medication</TableHead>
        <TableHead class="text-right">
          Quantity
        </TableHead>
        <TableHead>Status</TableHead>
        <TableHead>{{ props.batchesLabel ?? 'Batches' }}</TableHead>
        <TableHead>Instructions</TableHead>
        <TableHead v-if="hasActions" class="text-right">
          <span class="sr-only">Actions</span>
        </TableHead>
      </TableRow>
    </TableHeader>
    <TableBody>
      <TableRow v-for="order in props.orders" :key="order.id" :data-order-id="order.id">
        <TableCell data-stack="title" class="min-w-28 font-semibold break-words whitespace-normal">
          {{ order.activeIngredientName }}
          <p v-if="props.patientNames?.get(order.id)" class="text-xs font-normal text-muted-foreground touch:text-xs">
            for {{ props.patientNames.get(order.id) }}
          </p>
        </TableCell>
        <TableCell data-label="Quantity" class="text-right font-bold whitespace-nowrap tabular-nums">
          {{ formatQuantity(order.quantity, order.unitOfMeasurement) }}
        </TableCell>
        <!-- From tablet width the times sit under the status, so the table fits without an Ordered column. -->
        <TableCell data-label="Status" class="whitespace-nowrap">
          <OrderStatusBadge :status="order.status" />
          <OrderPreparedToggle
            v-if="order.status === 'PENDING'"
            class="mt-1"
            :prepared-at="order.preparedAt"
            :editable="!!props.canPrepare"
            :label="order.activeIngredientName"
            @toggle="prepared => emit('prepare', order, prepared)"
          />
          <p v-if="order.status === 'DISPENSED' && order.dispensedAt" class="mt-0.5 text-xs text-muted-foreground tabular-nums touch:text-xs">
            <span class="max-md:hidden">Dispensed </span><time :datetime="order.dispensedAt">{{ formatLogTime(order.dispensedAt) }}</time>
          </p>
          <p class="mt-0.5 text-xs text-muted-foreground tabular-nums max-md:hidden">
            Ordered <time :datetime="order.createdAt">{{ formatLogTime(order.createdAt) }}</time>
          </p>
        </TableCell>
        <TableCell :data-label="order.status === 'DISPENSED' ? 'Dispensed from' : 'Batches'" class="min-w-48 whitespace-normal" :class="order.allocations.length === 0 && order.status !== 'PENDING' && 'max-md:hidden!'">
          <OrderAllocations
            :allocations="order.allocations"
            :unit="order.unitOfMeasurement"
            :pending="order.status === 'PENDING'"
            :label="order.status === 'DISPENSED' ? 'Dispensed from' : 'Dispense from'"
          />
          <span v-if="order.allocations.length === 0 && order.status === 'CANCELLED'" class="text-xs text-muted-foreground max-md:hidden">Released</span>
        </TableCell>
        <TableCell data-label="Instructions" class="min-w-36 break-words whitespace-normal">
          <p>{{ order.dosageInstructions }}</p>
          <p v-if="order.remarks" class="text-xs text-muted-foreground touch:text-xs">
            <span class="font-semibold">Remarks:</span> {{ order.remarks }}
          </p>
        </TableCell>
        <TableCell data-label="Ordered" class="text-xs whitespace-nowrap text-muted-foreground tabular-nums md:hidden touch:text-xs">
          <time :datetime="order.createdAt">{{ formatLogTime(order.createdAt) }}</time>
        </TableCell>
        <TableCell v-if="hasActions" data-stack="actions" class="text-right" :class="order.status === 'DISPENSED' || (order.status === 'CANCELLED' && !props.canDelete) ? 'max-md:hidden!' : ''">
          <div class="flex items-center justify-end gap-1">
            <template v-if="order.status === 'PENDING'">
              <Button variant="ghost" size="sm" :aria-label="`Change order ${order.activeIngredientName}`" @click="emit('change', order)">
                <PhPencilSimple aria-hidden="true" /> Change
              </Button>
              <RowActionsMenu :label="`More actions for ${order.activeIngredientName}`">
                <DropdownMenuItem
                  v-if="order.allocations.length > 0"
                  class="touch:min-h-11 touch:text-sm"
                  @select="emit('changeBatch', order)"
                >
                  <PhArrowsLeftRight aria-hidden="true" /> Change batch
                </DropdownMenuItem>
                <DropdownMenuItem variant="destructive" class="touch:min-h-11 touch:text-sm" @select="emit('cancel', order)">
                  <PhX aria-hidden="true" /> Cancel order
                </DropdownMenuItem>
              </RowActionsMenu>
              <!-- Outlined: in a log many rows can be pending, and a column of solid buttons would drown the data. -->
              <Button
                variant="outline"
                size="sm"
                class="border-success/40 text-success hover:bg-success-subtle hover:text-success"
                :disabled="props.dispensing.has(order.id)"
                :aria-label="`Dispense ${formatQuantity(order.quantity, order.unitOfMeasurement)} of ${order.activeIngredientName}`"
                @click="emit('dispense', order)"
              >
                <PhCheck aria-hidden="true" /> Dispense
              </Button>
            </template>
            <RowActionsMenu
              v-else-if="order.status === 'CANCELLED' && props.canDelete"
              :label="`More actions for cancelled order ${order.activeIngredientName}`"
            >
              <DropdownMenuItem variant="destructive" class="touch:min-h-11 touch:text-sm" @select="emit('delete', order)">
                <PhTrash aria-hidden="true" /> Delete cancelled order
              </DropdownMenuItem>
            </RowActionsMenu>
          </div>
        </TableCell>
      </TableRow>
    </TableBody>
  </Table>
</template>
