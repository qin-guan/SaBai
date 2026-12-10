<script setup lang="ts">
import { PhArrowsLeftRight, PhArrowUUpLeft, PhCheck, PhPackage, PhPencilSimple, PhX } from '@phosphor-icons/vue'
import { Button } from '@/components/ui/button'
import { DropdownMenuItem } from '@/components/ui/dropdown-menu'
import type { BoardCard } from '~/utils/orderBoard'

/**
 * One order on the pharmacy board: who it is for, what and how much, the
 * batches to take it from, and the step that moves it to the next lane
 * (Waiting → Packed → Dispensed). Dispensed cards are read-only.
 */
const props = defineProps<{
  card: BoardCard
  /** The patient's drug allergy, when the patient list is loaded. */
  allergy?: string | null
  /** Pharmacy roles can pack and unpack. */
  canPrepare: boolean
  /** Being dispensed (or waiting out the undo window). */
  busy: boolean
}>()
const emit = defineEmits<{
  prepare: [prepared: boolean]
  dispense: []
  change: []
  cancel: []
  changeBatch: []
}>()

const label = computed(() => `${props.card.medicationName} for ${props.card.patientName}`)
const open = computed(() => props.card.lane !== 'dispensed')
</script>

<template>
  <article class="flex flex-col gap-1.5 border border-l-[3px] bg-card p-2 shadow-xs" :class="card.lane === 'packed' ? 'border-l-primary' : card.lane === 'dispensed' ? 'border-l-success' : 'border-l-warning'" :data-order-id="card.id">
    <div class="flex items-start gap-2">
      <div class="min-w-0 flex-1">
        <p class="truncate text-sm font-semibold touch:text-base">
          {{ card.patientName }}
        </p>
        <p class="flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
          <PatientCode v-if="card.patientDisplayId" :id="card.patientDisplayId" :village-code="card.villageCode ?? null" :display-id="card.patientDisplayId" />
          <time :datetime="card.createdAt" class="tabular-nums">Ordered {{ formatLogTime(card.createdAt) }}</time>
        </p>
      </div>
      <AllergyFlag :allergy="allergy" />
    </div>

    <div class="min-w-0 text-xs touch:text-sm">
      <p class="flex flex-wrap items-baseline justify-between gap-x-2 font-bold text-chrome">
        <span class="flex flex-wrap items-center gap-x-2">
          <span class="break-words">{{ card.medicationName }}</span>
          <StockLevelBadge v-if="open" :low="card.isLowStock" />
        </span>
        <span class="tabular-nums">{{ formatQuantity(card.quantity, card.unit) }}</span>
      </p>
      <p class="mt-0.5 break-words">
        {{ card.dosageInstructions }}
      </p>
      <p v-if="card.remarks" class="mt-0.5 break-words text-muted-foreground">
        <span class="font-semibold">Remarks:</span> {{ card.remarks }}
      </p>
    </div>

    <OrderAllocations :allocations="card.allocations" :unit="card.unit" :pending="open" :label="open ? 'Dispense from' : 'Dispensed from'" />

    <p v-if="card.lane === 'packed' && card.preparedAt" class="text-xs font-semibold text-primary">
      Packed <time :datetime="card.preparedAt" class="font-normal tabular-nums">{{ formatLogTime(card.preparedAt) }}</time>
    </p>
    <p v-else-if="card.lane === 'dispensed' && card.dispensedAt" class="text-xs font-semibold text-success">
      Dispensed <time :datetime="card.dispensedAt" class="font-normal tabular-nums">{{ formatLogTime(card.dispensedAt) }}</time>
    </p>

    <div v-if="open" class="flex flex-wrap items-center gap-1.5">
      <Button
        v-if="card.lane === 'waiting' && canPrepare"
        variant="outline"
        size="sm"
        :disabled="busy"
        :aria-label="`Mark ${label} as packed`"
        data-pack
        @click="emit('prepare', true)"
      >
        <PhPackage aria-hidden="true" /> Packed
      </Button>
      <Button
        variant="success"
        size="sm"
        :disabled="busy"
        :aria-label="`Dispense ${formatQuantity(card.quantity, card.unit)} of ${label}`"
        data-dispense
        @click="emit('dispense')"
      >
        <PhCheck aria-hidden="true" /> {{ busy ? 'Dispensing…' : 'Dispense' }}
      </Button>
      <span class="ml-auto flex items-center gap-1">
        <Button variant="ghost" size="sm" :aria-label="`Change order ${label}`" @click="emit('change')">
          <PhPencilSimple aria-hidden="true" /> Change
        </Button>
        <RowActionsMenu :label="`More actions for ${label}`">
          <DropdownMenuItem v-if="card.lane === 'packed' && canPrepare" class="touch:min-h-11 touch:text-sm" data-unpack @select="emit('prepare', false)">
            <PhArrowUUpLeft aria-hidden="true" /> Move back to waiting
          </DropdownMenuItem>
          <DropdownMenuItem v-if="card.allocations.length > 0" class="touch:min-h-11 touch:text-sm" @select="emit('changeBatch')">
            <PhArrowsLeftRight aria-hidden="true" /> Change batch
          </DropdownMenuItem>
          <DropdownMenuItem variant="destructive" class="touch:min-h-11 touch:text-sm" data-cancel-order @select="emit('cancel')">
            <PhX aria-hidden="true" /> Cancel order
          </DropdownMenuItem>
        </RowActionsMenu>
      </span>
    </div>
  </article>
</template>
