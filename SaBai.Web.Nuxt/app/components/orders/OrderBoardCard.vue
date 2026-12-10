<script setup lang="ts">
import { PhArrowsLeftRight, PhArrowUUpLeft, PhCheck, PhChecks, PhCheckSquare, PhPackage, PhPencilSimple, PhX } from '@phosphor-icons/vue'
import { Button } from '@/components/ui/button'
import { DropdownMenuItem } from '@/components/ui/dropdown-menu'
import { formatVisitDate } from '@/utils/visit'
import type { BoardCard, BoardOrder } from '~/utils/orderBoard'

/**
 * One patient visit on the pharmacy board: who it is for (once), the
 * diagnoses, and the medications as rows. The pharmacist packs one bag per
 * patient, so the card moves as a whole (Waiting → Packed → Dispensed): rows
 * are packed with their Pack button (or "Pack all"), and only a fully packed
 * card can be dispensed. Rows can be changed or cancelled; dispensed cards are
 * read-only. The patient's name opens their record.
 */
const props = defineProps<{
  card: BoardCard
  /** The patient's drug allergy, when the patient list is loaded. */
  allergy?: string | null
  /** Pharmacy roles can pack and unpack. */
  canPrepare: boolean
  /** Ids of the orders being dispensed (or waiting out the undo window). */
  dispensing: ReadonlySet<string>
}>()
const emit = defineEmits<{
  prepare: [order: BoardOrder, prepared: boolean]
  prepareAll: [prepared: boolean]
  dispense: [order: BoardOrder]
  dispenseAll: []
  change: [order: BoardOrder]
  cancel: [order: BoardOrder]
  changeBatch: [order: BoardOrder]
}>()

const open = computed(() => props.card.lane !== 'dispensed')
const total = computed(() => props.card.orders.length)
const unpackedCount = computed(() => total.value - props.card.packedCount)
const allBusy = computed(() => total.value > 0 && props.card.orders.every(o => props.dispensing.has(o.id)))
const showProgress = computed(() => props.card.lane === 'waiting' && (total.value > 1 || props.card.packedCount > 0))
const labelOf = (order: BoardOrder) => `${order.medicationName} for ${props.card.patientName}`
const isPacked = (order: BoardOrder) => open.value && !!order.preparedAt
</script>

<template>
  <article
    class="flex flex-col gap-2 border border-l-[3px] bg-card p-2 shadow-xs"
    :class="card.lane === 'packed' ? 'border-l-primary' : card.lane === 'dispensed' ? 'border-l-success' : 'border-l-warning'"
    :data-card-id="card.id"
    :data-visit-id="card.visitId"
  >
    <header class="flex items-start gap-2">
      <div class="min-w-0 flex-1">
        <p class="truncate text-sm font-semibold touch:text-base">
          <NuxtLink
            v-if="card.patientId"
            :to="paths.patientDetail(card.patientId)"
            class="underline decoration-border underline-offset-2 hover:decoration-current focus-visible:outline-2 focus-visible:outline-ring"
            :aria-label="`Open ${card.patientName}'s record`"
            data-patient-link
          >
            {{ card.patientName }}
          </NuxtLink>
          <template v-else>
            {{ card.patientName }}
          </template>
        </p>
        <p class="flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground touch:text-sm">
          <PatientCode v-if="card.patientDisplayId" :id="card.patientDisplayId" :village-code="card.villageCode ?? null" :display-id="card.patientDisplayId" />
          <span v-if="card.visitDate">Visit {{ formatVisitDate(card.visitDate) }}</span>
          <span v-if="showProgress" class="font-semibold text-chrome tabular-nums" data-pack-progress>{{ card.packedCount }} of {{ total }} packed</span>
        </p>
      </div>
      <AllergyFlag :allergy="allergy" />
    </header>

    <ul v-if="card.diagnoses.length > 0" class="flex min-w-0 flex-wrap items-center gap-1" aria-label="Diagnoses">
      <li
        v-for="(diagnosis, index) in card.diagnoses"
        :key="index"
        class="border border-border bg-muted px-1.5 py-0.5 text-xs touch:text-sm"
      >
        <span v-if="diagnosis.category" class="font-semibold text-muted-foreground">{{ diagnosis.category }}: </span>{{ diagnosis.details }}
      </li>
    </ul>

    <ul class="flex flex-col divide-y divide-border border-y border-border" :aria-label="`Medications for ${card.patientName}`">
      <li
        v-for="order in card.orders"
        :key="order.id"
        class="flex flex-col gap-1 py-1.5 text-xs touch:text-sm"
        :class="isPacked(order) && 'bg-muted/40'"
        :data-order-id="order.id"
      >
        <div class="flex items-start gap-2">
          <PhCheckSquare v-if="isPacked(order)" weight="fill" class="mt-0.5 size-4 shrink-0 text-success" aria-hidden="true" />

          <div class="min-w-0 flex-1" :class="isPacked(order) && 'opacity-75'">
            <p class="flex flex-wrap items-baseline justify-between gap-x-2 font-bold text-chrome">
              <span class="flex flex-wrap items-center gap-x-2">
                <span class="break-words">{{ order.medicationName }}</span>
                <StockLevelBadge v-if="open" :low="order.isLowStock" />
              </span>
              <span class="tabular-nums">{{ formatQuantity(order.quantity, order.unit) }}</span>
            </p>
            <p class="mt-0.5 break-words">
              {{ order.dosageInstructions }}
            </p>
            <p v-if="order.remarks" class="mt-0.5 break-words text-muted-foreground">
              <span class="font-semibold">Remarks:</span> {{ order.remarks }}
            </p>
          </div>

          <span v-if="open && dispensing.has(order.id)" class="shrink-0 text-xs font-semibold text-muted-foreground">Dispensing…</span>
          <Button
            v-if="open && canPrepare && !order.preparedAt"
            variant="outline"
            size="sm"
            class="shrink-0"
            :aria-label="`Pack ${labelOf(order)}`"
            data-pack
            @click="emit('prepare', order, true)"
          >
            <PhPackage aria-hidden="true" /> Pack
          </Button>
          <RowActionsMenu v-if="open" :label="`More actions for ${labelOf(order)}`">
            <DropdownMenuItem
              v-if="canPrepare && order.preparedAt"
              class="touch:min-h-11 touch:text-sm"
              :disabled="dispensing.has(order.id)"
              data-unpack
              @select="emit('prepare', order, false)"
            >
              <PhArrowUUpLeft aria-hidden="true" /> Unpack
            </DropdownMenuItem>
            <DropdownMenuItem
              v-if="card.lane === 'packed' && total > 1"
              class="touch:min-h-11 touch:text-sm"
              :disabled="dispensing.has(order.id)"
              data-dispense
              @select="emit('dispense', order)"
            >
              <PhCheck aria-hidden="true" /> Dispense this one only
            </DropdownMenuItem>
            <DropdownMenuItem class="touch:min-h-11 touch:text-sm" :disabled="dispensing.has(order.id)" @select="emit('change', order)">
              <PhPencilSimple aria-hidden="true" /> Change
            </DropdownMenuItem>
            <DropdownMenuItem
              v-if="order.allocations.length > 0"
              class="touch:min-h-11 touch:text-sm"
              :disabled="dispensing.has(order.id)"
              data-change-batch-open
              @select="emit('changeBatch', order)"
            >
              <PhArrowsLeftRight aria-hidden="true" /> Change batch
            </DropdownMenuItem>
            <DropdownMenuItem variant="destructive" class="touch:min-h-11 touch:text-sm" :disabled="dispensing.has(order.id)" data-cancel-order @select="emit('cancel', order)">
              <PhX aria-hidden="true" /> Cancel order
            </DropdownMenuItem>
          </RowActionsMenu>
        </div>

        <div :class="isPacked(order) && 'pl-6'">
          <OrderAllocations :allocations="order.allocations" :unit="order.unit" :pending="open" :label="open ? 'Dispense from' : 'Dispensed from'" />
          <p v-if="!open && order.dispensedAt" class="mt-0.5 text-xs font-semibold text-success">
            Dispensed <time :datetime="order.dispensedAt" class="font-normal tabular-nums">{{ formatLogTime(order.dispensedAt) }}</time>
          </p>
          <p v-else-if="isPacked(order) && order.preparedAt" class="mt-0.5 text-xs font-semibold text-primary">
            Packed <time :datetime="order.preparedAt" class="font-normal tabular-nums">{{ formatLogTime(order.preparedAt) }}</time>
          </p>
        </div>
      </li>
    </ul>

    <footer v-if="card.lane === 'packed' || (canPrepare && card.lane === 'waiting' && unpackedCount > 1)" class="flex flex-wrap items-center gap-1.5">
      <Button
        v-if="card.lane === 'waiting'"
        size="sm"
        class="ml-auto"
        :aria-label="`Pack all medications for ${card.patientName}`"
        data-pack-all
        @click="emit('prepareAll', true)"
      >
        <PhPackage aria-hidden="true" /> Pack all ({{ unpackedCount }})
      </Button>
      <Button
        v-if="canPrepare && card.lane === 'packed'"
        variant="ghost"
        size="sm"
        :disabled="allBusy"
        data-unpack-all
        @click="emit('prepareAll', false)"
      >
        <PhArrowUUpLeft aria-hidden="true" /> Move back to waiting
      </Button>
      <Button
        v-if="card.lane === 'packed'"
        variant="success"
        size="sm"
        class="ml-auto"
        :disabled="allBusy"
        :aria-label="total === 1 ? `Dispense ${labelOf(card.orders[0]!)}` : `Dispense all ${total} medications for ${card.patientName}`"
        data-dispense-all
        @click="emit('dispenseAll')"
      >
        <component :is="total === 1 ? PhCheck : PhChecks" aria-hidden="true" />
        {{ allBusy ? 'Dispensing…' : total === 1 ? 'Dispense' : `Dispense all (${total})` }}
      </Button>
    </footer>
  </article>
</template>
