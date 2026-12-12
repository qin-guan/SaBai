<script setup lang="ts">
import { PhArrowsLeftRight, PhArrowUUpLeft, PhCheck, PhChecks, PhPackage, PhPencilSimple, PhX } from '@phosphor-icons/vue'
import { Button } from '@/components/ui/button'
import { DropdownMenuItem } from '@/components/ui/dropdown-menu'
import { formatVisitDate } from '@/utils/visit'
import type { BoardCard, BoardOrder } from '~/utils/orderBoard'

/**
 * One patient visit on the pharmacy board: who it is for (once), the
 * diagnoses, and the medications as rows. The pharmacist packs one bag per
 * patient, so the card moves as a whole (Waiting → Packed → Dispensed). Each
 * row has one pack box at its left: tap it to mark the medication packed, tap
 * again to unpack (or use "Pack all"); only a fully packed card can be
 * dispensed. Rows can be changed or cancelled; dispensed cards are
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
/** "02:57": the time of day only; the board is a same-day view. */
const formatTime = (value: string) => {
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? value : date.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })
}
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
        <p class="truncate text-base font-semibold">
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
        </p>
      </div>
      <AllergyFlag :allergy="allergy" />
    </header>

    <div v-if="showProgress" class="flex items-center gap-2" data-pack-progress>
      <div
        class="flex flex-1 gap-0.5"
        role="progressbar"
        aria-valuemin="0"
        :aria-valuenow="card.packedCount"
        :aria-valuemax="total"
        :aria-valuetext="`${card.packedCount} of ${total} packed`"
        :aria-label="`Packing progress for ${card.patientName}`"
      >
        <span v-for="n in total" :key="n" class="h-1.5 flex-1" :class="n <= card.packedCount ? 'bg-success' : 'bg-border'" />
      </div>
      <span class="text-xs font-semibold whitespace-nowrap text-chrome tabular-nums touch:text-sm" aria-hidden="true">{{ card.packedCount }} of {{ total }} packed</span>
    </div>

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
        class="grid items-start gap-x-1 py-2 text-sm touch:text-base"
        :class="[open ? 'grid-cols-[auto_minmax(0,1fr)_auto]' : 'grid-cols-[minmax(0,1fr)_auto] pl-1', isPacked(order) && 'bg-success-subtle']"
        :data-order-id="order.id"
      >
        <PackCheck
          v-if="open"
          :packed="isPacked(order)"
          :interactive="canPrepare"
          :disabled="dispensing.has(order.id)"
          :label="labelOf(order)"
          @toggle="emit('prepare', order, !isPacked(order))"
        />

        <div class="flex min-w-0 flex-col gap-1" :class="open ? 'pt-1' : ''">
          <p class="flex items-start justify-between gap-x-3 font-bold text-chrome">
            <span class="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5">
              <span class="break-words">{{ order.medicationName }}</span>
              <StockLevelBadge v-if="open" :low="order.isLowStock" />
            </span>
            <span class="shrink-0 whitespace-nowrap tabular-nums">{{ formatQuantity(order.quantity, order.unit) }}</span>
          </p>
          <p class="break-words">
            {{ order.dosageInstructions }}
          </p>
          <p v-if="order.remarks" class="break-words border-l-4 border-warning-border bg-warning-subtle px-2 py-1 text-xs touch:text-sm">
            <span class="font-bold">Remarks:</span> {{ order.remarks }}
          </p>
          <OrderAllocations :allocations="order.allocations" :unit="order.unit" :pending="open" :label="open ? 'Dispense from' : 'Dispensed from'" />
          <p v-if="!open && order.dispensedAt" class="text-xs font-semibold text-success touch:text-sm">
            Dispensed <time :datetime="order.dispensedAt" class="font-normal tabular-nums">{{ formatLogTime(order.dispensedAt) }}</time>
          </p>
          <p v-else-if="isPacked(order) && order.preparedAt" class="text-xs font-semibold text-success touch:text-sm">
            Packed <time :datetime="order.preparedAt" class="tabular-nums">{{ formatTime(order.preparedAt) }}</time>
          </p>
        </div>

        <div class="flex items-center gap-1 self-start pt-1">
          <span v-if="open && dispensing.has(order.id)" class="text-xs font-semibold text-muted-foreground">Dispensing…</span>
          <RowActionsMenu v-if="open" :label="`More actions for ${labelOf(order)}`">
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
      </li>
    </ul>

    <footer v-if="card.lane === 'packed' || (canPrepare && card.lane === 'waiting' && unpackedCount > 1)" class="flex flex-wrap items-center gap-1.5">
      <Button
        v-if="card.lane === 'waiting'"
        class="ml-auto touch:h-11 touch:text-base"
        :aria-label="`Pack all medications for ${card.patientName}`"
        data-pack-all
        @click="emit('prepareAll', true)"
      >
        <PhPackage aria-hidden="true" /> Pack all ({{ unpackedCount }})
      </Button>
      <Button
        v-if="canPrepare && card.lane === 'packed'"
        variant="ghost"
        class="touch:h-11 touch:text-base"
        :disabled="allBusy"
        data-unpack-all
        @click="emit('prepareAll', false)"
      >
        <PhArrowUUpLeft aria-hidden="true" /> Move back to waiting
      </Button>
      <Button
        v-if="card.lane === 'packed'"
        variant="success"
        class="ml-auto touch:h-11 touch:text-base"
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
