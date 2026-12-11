<script setup lang="ts">
import { PhCaretRight } from '@phosphor-icons/vue'
import { useMediaQuery } from '@vueuse/core'
import { cardsByLane, countBoardOrders, ORDER_LANES, type BoardCard, type BoardOrder, type OrderLane } from '~/utils/orderBoard'

/**
 * The pharmacy board: Waiting → Packed → Dispensed, one lane each, like the
 * referrals board. Wide screens show the three lanes side by side; phones and
 * tablets show one at a time, picked in the step bar. The page owns the data
 * and the writes; this reports what was asked.
 */
const props = defineProps<{
  cards: readonly BoardCard[]
  canPrepare: boolean
  dispensing: ReadonlySet<string>
  allergyOf: (displayId: string | null) => string | null | undefined
  /** Changes when the filters do, which takes every lane back to its first page. */
  resetKey: unknown
  filtered: boolean
}>()
const emit = defineEmits<{
  prepare: [card: BoardCard, order: BoardOrder, prepared: boolean]
  prepareAll: [card: BoardCard, prepared: boolean]
  dispense: [card: BoardCard, order: BoardOrder]
  dispenseAll: [card: BoardCard]
  change: [card: BoardCard, order: BoardOrder]
  cancel: [card: BoardCard, order: BoardOrder]
  changeBatch: [card: BoardCard, order: BoardOrder]
}>()

const byLane = computed(() => cardsByLane(props.cards))
const lists = {
  waiting: useIncrementalList(() => byLane.value.waiting, { pageSize: 20, resetOn: [() => props.resetKey], key: 'orders:waiting' }),
  packed: useIncrementalList(() => byLane.value.packed, { pageSize: 20, resetOn: [() => props.resetKey], key: 'orders:packed' }),
  dispensed: useIncrementalList(() => byLane.value.dispensed, { pageSize: 20, resetOn: [() => props.resetKey], key: 'orders:dispensed' }),
}
const lanes = computed(() => ORDER_LANES.map(l => ({
  ...l,
  count: byLane.value[l.key].length,
  orderCount: countBoardOrders(byLane.value[l.key]),
  visible: lists[l.key].visible.value,
  hasMore: lists[l.key].hasMore.value,
})))

const isWide = useMediaQuery('(min-width: 1024px)')
const activeLane = useState<OrderLane>('orders:lane', () => 'waiting')
const shownLanes = computed(() => (isWide.value ? lanes.value : lanes.value.filter(l => l.key === activeLane.value)))
</script>

<template>
  <div class="flex flex-col gap-2" data-orders-board>
    <!-- Narrow screens: the steps of the flow, one lane shown at a time. -->
    <div
      v-if="!isWide"
      role="tablist"
      aria-label="Order status"
      class="sticky top-[var(--app-header-h)] z-[2] grid grid-cols-3 gap-px border border-border bg-border shadow-sm"
    >
      <button
        v-for="(lane, i) in lanes"
        :id="`order-step-${lane.key}`"
        :key="lane.key"
        type="button"
        role="tab"
        :aria-selected="activeLane === lane.key"
        :aria-controls="`order-lane-${lane.key}`"
        class="relative flex min-w-0 flex-col items-center bg-card px-1 pt-1.5 pb-2 text-center hover:bg-accent focus-visible:bg-accent focus-visible:outline-none"
        :class="activeLane === lane.key && 'bg-accent shadow-[inset_0_-3px_0_var(--color-primary)]'"
        @click="activeLane = lane.key"
      >
        <span class="text-lg leading-tight font-bold tabular-nums" :class="lane.count === 0 && 'text-muted-foreground'">{{ lane.count }}</span>
        <span class="w-full truncate text-xs font-bold text-chrome">{{ lane.label }}</span>
        <span class="w-full truncate text-xs text-muted-foreground tabular-nums">{{ lane.orderCount }} {{ lane.orderCount === 1 ? 'order' : 'orders' }}</span>
        <PhCaretRight v-if="i < lanes.length - 1" class="absolute top-1/2 -right-2 z-[1] size-4 -translate-y-1/2 border border-border bg-card p-0.5 text-muted-foreground" aria-hidden="true" />
      </button>
    </div>

    <div class="grid grid-cols-1 gap-2 lg:grid-cols-3 lg:items-start">
      <section
        v-for="(lane, i) in shownLanes"
        :id="`order-lane-${lane.key}`"
        :key="lane.key"
        :data-lane="lane.key"
        :role="isWide ? undefined : 'tabpanel'"
        :aria-labelledby="isWide ? `order-lane-${lane.key}-title` : `order-step-${lane.key}`"
        class="flex min-w-0 flex-col border border-border bg-muted/50"
      >
        <header v-if="isWide" class="sticky top-[var(--app-header-h)] z-[2] flex items-center gap-2 border-b border-border bg-band px-2.5 py-1.5">
          <h2 :id="`order-lane-${lane.key}-title`" class="min-w-0 flex-1 truncate text-sm font-bold text-chrome">
            {{ lane.label }}
            <span class="ml-1 font-semibold text-muted-foreground tabular-nums">{{ lane.count }} {{ lane.count === 1 ? 'patient' : 'patients' }} · {{ lane.orderCount }} {{ lane.orderCount === 1 ? 'order' : 'orders' }}</span>
          </h2>
          <PhCaretRight v-if="i < shownLanes.length - 1" class="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
        </header>

        <ul v-if="lane.count" class="flex flex-col gap-1.5 p-1.5" :aria-label="`${lane.label} patients`">
          <li v-for="card in lane.visible" :key="card.id">
            <OrderBoardCard
              :card="card"
              :allergy="allergyOf(card.patientDisplayId)"
              :can-prepare="canPrepare"
              :dispensing="dispensing"
              @prepare="(order, prepared) => emit('prepare', card, order, prepared)"
              @prepare-all="prepared => emit('prepareAll', card, prepared)"
              @dispense="order => emit('dispense', card, order)"
              @dispense-all="emit('dispenseAll', card)"
              @change="order => emit('change', card, order)"
              @cancel="order => emit('cancel', card, order)"
              @change-batch="order => emit('changeBatch', card, order)"
            />
          </li>
        </ul>
        <p v-else class="px-3 py-8 text-center text-xs text-muted-foreground touch:text-sm">
          {{ filtered ? 'None match these filters.' : lane.empty }}
        </p>
        <InfiniteListSentinel
          v-if="lane.count"
          :has-more="lane.hasMore"
          :shown="lane.visible.length"
          :total="lane.count"
          noun="patients"
          @more="lists[lane.key].showMore()"
        />
      </section>
    </div>
  </div>
</template>
