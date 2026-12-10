<script setup lang="ts">
import { PhFunnel, PhMagnifyingGlass, PhX } from '@phosphor-icons/vue'
import { toast } from 'vue-sonner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select'
import type { MedicationOrder, OrderSnapshot, PharmacyOrderItem } from '~/offline/mutations/medication'
import { dispensedCards, queueCards, type BoardCard, type BoardOrder, type DispensedOrderInput } from '~/utils/orderBoard'

useHead({ title: "Orders & dispensing · Sa'Bai" })

/**
 * The pharmacist's orders. First the board: one card per patient visit (one
 * bag), moving Waiting → Packed → Dispensed, with the medications as rows,
 * each with the batches it will be dispensed from (the system's, unless the
 * pharmacist chose others with "Change batch"). Pack a visit's medications (one
 * at a time or all at once), then dispense it once it is all packed; change or
 * cancel a row. Then the
 * history: dispensed, cancelled, or every order.
 *
 * The page owns the data and the writes; `OrderBoard` and
 * `OrderHistoryTable` show them and report what was asked.
 */

const route = useRoute()
const router = useRouter()
const { user } = useCurrentUser()
const { villageCodes } = useVillageCode()

const { data: pharmacyQueue, isPending: queuePending, isError: queueError, error: queueErr } = usePharmacyOrders()
const { data: allOrders, isPending: ordersPending, isError: ordersError, error: ordersErr } = useOrders()
const { data: patientsData } = usePatientsWithLatestVisit()

const updateOrder = useUpdateOrder()
const deleteOrder = useDeleteOrder()

type View = 'queue' | 'dispensed' | 'cancelled' | 'all'
const VIEWS: View[] = ['queue', 'dispensed', 'cancelled', 'all']
/** The view lives in the URL (`?view=dispensed`), so a reload or a shared link keeps it. */
const view = computed<View>({
  get: () => (VIEWS.includes(route.query.view as View) ? (route.query.view as View) : 'queue'),
  set: (value) => {
    const { view: _view, ...query } = route.query
    router.replace({ query: value === 'queue' ? query : { ...query, view: value } })
  },
})

const search = ref('')
const villageCode = ref('')
const lowStockOnly = ref(false)

interface OrderContext { order: MedicationOrder, visitId?: string, patientName?: string }
const changing = ref<OrderContext | null>(null)
const cancelling = ref<OrderContext | null>(null)
const rebatching = ref<{
  order: { orderId: string, medicationName: string, quantity: number, unit?: string }
  before: OrderSnapshot
  visitId?: string
  patientName?: string
} | null>(null)
const dispensing = ref(new Set<string>())

// Marking an order prepared is for the pharmacy roles (the API's PharmacyWork).
const canPrepare = computed(() => !!user.value?.roles.some(r => ['admin', 'member', 'pharmacist'].includes(r)))

// Deleting an order is for the doctor roles (the API's DoctorWork).
const canDelete = computed(() => !!user.value?.roles.some(r => ['admin', 'member', 'doctor'].includes(r)))

// Deep link from a patient or visit (?patient= or ?visit=).
const filterPatient = computed(() => (route.query.patient ? String(route.query.patient) : null))
const filterVisit = computed(() => (route.query.visit ? String(route.query.visit) : null))

// Lookups
const ordersById = computed(() => new Map((allOrders.value ?? []).map(o => [o.id, o])))

type PatientRow = NonNullable<typeof patientsData.value>['patients'][number]
const patientsByDisplayId = computed(() => {
  const map = new Map<string, PatientRow>()
  for (const p of patientsData.value?.patients ?? []) {
    if (p.displayId)
      map.set(String(p.displayId), p)
  }
  return map
})
const patientOf = (displayId: string) => patientsByDisplayId.value.get(String(displayId)) ?? null

/** Who each pending order is for (the order list itself does not say). */
const patientNameByOrder = computed(() => {
  const names = new Map<string, string>()
  for (const group of pharmacyQueue.value ?? []) {
    for (const visit of group.visits) {
      for (const order of visit.orders) names.set(order.orderId, group.patient.name)
    }
  }
  return names
})
const visitByOrder = computed(() => {
  const visits = new Map<string, string>()
  for (const group of pharmacyQueue.value ?? []) {
    for (const visit of group.visits) {
      for (const order of visit.orders) visits.set(order.orderId, visit.visitId)
    }
  }
  return visits
})

const queueCounts = computed(() => countPharmacyQueue(pharmacyQueue.value ?? []))
const countByStatus = (status: string) => (allOrders.value ?? []).filter(o => o.status === status).length

const cells = computed<{ key: View, label: string, count: number | null, detail: string }[]>(() => [
  {
    key: 'queue',
    label: 'To dispense',
    count: pharmacyQueue.value ? queueCounts.value.orders : null,
    detail: pharmacyQueue.value
      ? `for ${queueCounts.value.patients} ${queueCounts.value.patients === 1 ? 'patient' : 'patients'}`
      : 'pending orders',
  },
  { key: 'dispensed', label: 'Dispensed', count: allOrders.value ? countByStatus('DISPENSED') : null, detail: 'already dispensed' },
  { key: 'cancelled', label: 'Cancelled', count: allOrders.value ? countByStatus('CANCELLED') : null, detail: 'not dispensed' },
  { key: 'all', label: 'All orders', count: allOrders.value ? allOrders.value.length : null, detail: 'every status' },
])

const filteredQueue = computed(() => sortPharmacyQueue(filterPharmacyQueue(pharmacyQueue.value ?? [], {
  query: search.value,
  villageCode: villageCode.value,
  lowStockOnly: lowStockOnly.value,
  visitId: filterVisit.value,
  patient: filterPatient.value,
}, {
  remarksOf: id => ordersById.value.get(id)?.remarks,
  patientIdOf: displayId => patientOf(displayId)?.id?.toString(),
})))
const shownQueue = computed(() => countPharmacyQueue(filteredQueue.value))

// The board: one card per patient visit. Pending orders (Waiting, then Packed once all are packed) and the dispensed ones.
const dispensedBoardCards = computed<BoardCard[]>(() => {
  const query = search.value.trim().toLowerCase()
  const inputs = (allOrders.value ?? [])
    .filter((o) => {
      if (o.status !== 'DISPENSED')
        return false
      if (filterVisit.value && String(o.visitId) !== filterVisit.value)
        return false
      if (filterPatient.value) {
        const wanted = filterPatient.value.trim().toLowerCase()
        const known = (patientsData.value?.patients ?? []).find(pt =>
          String(pt.id).toLowerCase() === wanted || String(pt.displayId ?? '').toLowerCase() === wanted)
        if (String(o.patientId).toLowerCase() !== String(known?.id ?? wanted).toLowerCase())
          return false
      }
      const displayId = o.patientDisplayId ?? ''
      if (villageCode.value && !displayId.startsWith(villageCode.value))
        return false
      if (!query)
        return true
      return o.activeIngredientName.toLowerCase().includes(query)
        || o.dosageInstructions.toLowerCase().includes(query)
        || (o.remarks ?? '').toLowerCase().includes(query)
        || (o.patientName ?? '').toLowerCase().includes(query)
        || displayId.toLowerCase().includes(query)
        || o.allocations.some(a => a.brandName.toLowerCase().includes(query) || a.location.toLowerCase().includes(query))
    })
    .map((o): DispensedOrderInput => ({
      visitId: String(o.visitId),
      patientName: o.patientName ?? patientNameByOrder.value.get(o.id) ?? 'Patient',
      patientId: o.patientId != null ? String(o.patientId) : null,
      patientDisplayId: o.patientDisplayId ?? null,
      villageCode: null,
      order: {
        id: o.id,
        medicationName: o.activeIngredientName,
        quantity: o.quantity,
        unit: o.unitOfMeasurement,
        dosageInstructions: o.dosageInstructions,
        remarks: o.remarks ?? null,
        allocations: o.allocations,
        isLowStock: false,
        createdAt: o.createdAt,
        preparedAt: o.preparedAt ?? null,
        dispensedAt: o.dispensedAt,
      },
    }))
  return dispensedCards(inputs)
})
const boardCards = computed<BoardCard[]>(() => [
  ...queueCards(filteredQueue.value, {
    remarksOf: id => ordersById.value.get(id)?.remarks,
    patientIdOf: displayId => patientOf(displayId)?.id?.toString(),
  }),
  ...dispensedBoardCards.value,
])
const boardLoading = computed(() => queuePending.value && !pharmacyQueue.value)
const allergyOf = (displayId: string | null) => (displayId ? patientOf(displayId)?.drugAllergy : null)

// Board actions: the card knows its visit, the row its order; the writes are the ones the queue always used.
function cardDispense(card: BoardCard, order: BoardOrder) {
  if (order.item)
    dispense(order.id, snapshotOf(order.item), card.visitId, card.patientName)
}
/** One dispense (one undo toast) for every pending order of the visit that is not already on its way. */
function cardDispenseAll(card: BoardCard) {
  dispenseWithUndo(card.orders
    .filter(o => o.item && !dispensing.value.has(o.id))
    .map(o => ({ orderId: o.id, before: snapshotOf(o.item!), visitId: card.visitId, patientName: card.patientName })))
}
function cardPrepare(card: BoardCard, order: BoardOrder, prepared: boolean) {
  if (order.item)
    setPrepared(order.id, prepared, snapshotOf(order.item), card.visitId, card.patientName)
}
/** Packs (or unpacks) every order of the visit that is not yet in that state, with one summary toast. */
async function cardPrepareAll(card: BoardCard, prepared: boolean) {
  const todo = card.orders.filter(o => o.item && !!o.preparedAt !== prepared)
  if (todo.length === 0)
    return
  const results = await Promise.all(todo.map(o =>
    setPrepared(o.id, prepared, snapshotOf(o.item!), card.visitId, card.patientName, true)))
  const failed = results.filter(ok => !ok).length
  const done = todo.length - failed
  const who = card.patientName ? ` for ${card.patientName}` : ''
  if (failed === 0)
    toast.success(prepared ? `Packed ${done} ${done === 1 ? 'order' : 'orders'}${who}.` : `Moved ${done} ${done === 1 ? 'order' : 'orders'}${who} back to waiting.`)
  else
    toast.error(`Couldn't update ${failed} of ${todo.length} orders${who}.${done ? ` ${done} updated.` : ''}`)
}
function cardChange(card: BoardCard, order: BoardOrder) {
  startChange(order.id, card.visitId, card.patientName)
}
function cardCancel(card: BoardCard, order: BoardOrder) {
  startCancel(order.id, card.visitId, card.patientName)
}
function cardChangeBatch(card: BoardCard, order: BoardOrder) {
  if (order.item)
    startRebatch(order.item, card.visitId, card.patientName)
}

const filteredHistory = computed(() => {
  let orders = allOrders.value ?? []
  // Keep a patient or visit deep link on every view, not only the queue.
  if (filterVisit.value) orders = orders.filter(o => String(o.visitId) === filterVisit.value)
  if (filterPatient.value) {
    const wanted = filterPatient.value.trim().toLowerCase()
    const known = (patientsData.value?.patients ?? []).find(p =>
      String(p.id).toLowerCase() === wanted || String(p.displayId ?? '').toLowerCase() === wanted)
    const patientId = String(known?.id ?? wanted).toLowerCase()
    orders = orders.filter(o => String(o.patientId).toLowerCase() === patientId)
  }
  if (view.value === 'dispensed') orders = orders.filter(o => o.status === 'DISPENSED')
  else if (view.value === 'cancelled') orders = orders.filter(o => o.status === 'CANCELLED')

  const query = search.value.trim().toLowerCase()
  if (query) {
    orders = orders.filter(o =>
      o.activeIngredientName.toLowerCase().includes(query)
      || o.dosageInstructions.toLowerCase().includes(query)
      || (o.remarks ?? '').toLowerCase().includes(query)
      || (patientNameByOrder.value.get(o.id) ?? '').toLowerCase().includes(query)
      || o.allocations.some(a => a.brandName.toLowerCase().includes(query) || a.location.toLowerCase().includes(query)),
    )
  }
  return sortOrdersForPharmacy(orders)
})

const hasFilters = computed(() => !!search.value.trim() || (view.value === 'queue' && (!!villageCode.value || lowStockOnly.value)))

// Both lists render a page at a time and add more as they are scrolled.
const listResetOn = [view, search, villageCode, lowStockOnly, filterPatient, filterVisit]
const historyList = useIncrementalList(filteredHistory, { resetOn: listResetOn, key: 'orders:history' })
const visibleHistory = historyList.visible
// The actions column shows when any listed order has one, rendered yet or not.
const historyHasActions = computed(() =>
  filteredHistory.value.some(o => o.status === 'PENDING' || (o.status === 'CANCELLED' && canDelete.value)),
)
const isDeepLinked = computed(() => !!filterPatient.value || !!filterVisit.value)

function clearFilters() {
  search.value = ''
  villageCode.value = ''
  lowStockOnly.value = false
}
function clearDeepLink() {
  const { patient: _patient, visit: _visit, ...query } = route.query
  router.replace({ path: route.path, query })
}

const historyTitle = computed(() => ({ queue: '', dispensed: 'Dispensed orders', cancelled: 'Cancelled orders', all: 'All orders' })[view.value])

/** What the optimistic edits need: the listed order, with the queue's (fresher) allocations. */
function snapshotOf(item: PharmacyOrderItem): OrderSnapshot {
  const full = ordersById.value.get(item.orderId)
  return {
    medicationActiveIngredientId: item.medicationActiveIngredientId || full?.medicationActiveIngredientId || '',
    ingredientName: item.medicationName,
    unit: item.unitOfMeasurement || full?.unitOfMeasurement || undefined,
    quantity: item.quantity,
    allocations: [...item.allocations],
  }
}

/** How long a dispense waits, so a mis-tap can be undone, before it is sent. */
const UNDO_WINDOW_MS = 5000

interface DispenseItem { orderId: string, before: OrderSnapshot, visitId?: string, patientName?: string }

/** Sends one dispense now (the order is already in `dispensing`). */
async function sendDispense({ orderId, before, visitId, patientName }: DispenseItem) {
  try {
    const outcome = await updateOrder.mutateAsync({
      id: orderId,
      changeId: uuidv7(),
      status: 'DISPENSED',
      before,
      visitId,
      patientName,
      dispensedById: user.value?.id ?? null,
      dispensedAt: new Date().toISOString(),
    })
    notifySaved(outcome, `Dispensed ${formatQuantity(before.quantity, before.unit)} of ${before.ingredientName}${patientName ? ` for ${patientName}` : ''}.`, 'order.dispense')
  }
  catch (err) {
    toast.error(getApiErrorMessage(err, `Couldn't dispense ${before.ingredientName}.`))
  }
  finally {
    dispensing.value.delete(orderId)
  }
}

/** Dispenses that are waiting out their undo window; sent at once if the page is left. */
const waiting = new Set<() => Promise<void>>()
onBeforeUnmount(() => {
  for (const send of [...waiting]) void send()
})

/**
 * Dispenses after a short delay and says so in a toast with Undo. Until it is
 * sent the orders show as "Dispensing…" and stock is untouched; Undo just
 * cancels the send.
 */
function dispenseWithUndo(items: DispenseItem[]) {
  const fresh = items.filter(item => !dispensing.value.has(item.orderId))
  if (fresh.length === 0)
    return
  for (const item of fresh) dispensing.value.add(item.orderId)

  let settled = false
  const send = async () => {
    if (settled)
      return
    settled = true
    clearTimeout(timer)
    waiting.delete(send)
    toast.dismiss(toastId)
    for (const item of fresh) await sendDispense(item)
  }
  const timer = setTimeout(send, UNDO_WINDOW_MS)
  waiting.add(send)

  const first = fresh[0]!
  const message = fresh.length === 1
    ? `Dispensing ${formatQuantity(first.before.quantity, first.before.unit)} of ${first.before.ingredientName}${first.patientName ? ` for ${first.patientName}` : ''}…`
    : `Dispensing ${fresh.length} orders${first.patientName ? ` for ${first.patientName}` : ''}…`
  const toastId = toast(message, {
    duration: UNDO_WINDOW_MS,
    action: {
      label: 'Undo',
      onClick: () => {
        if (settled)
          return
        settled = true
        clearTimeout(timer)
        waiting.delete(send)
        for (const item of fresh) dispensing.value.delete(item.orderId)
        toast.info('Dispense undone.')
      },
    },
  })
}

function dispense(orderId: string, before: OrderSnapshot, visitId?: string, patientName?: string) {
  dispenseWithUndo([{ orderId, before, visitId, patientName }])
}

/** Ticks or unticks "Prepared" on a pending order. Not dispensing: stock and status stay as they are. */
async function setPrepared(orderId: string, prepared: boolean, before: OrderSnapshot, visitId?: string, patientName?: string, quiet = false): Promise<boolean> {
  try {
    const outcome = await updateOrder.mutateAsync({
      id: orderId,
      changeId: uuidv7(),
      prepared,
      preparedById: user.value?.id ?? null,
      preparedAt: new Date().toISOString(),
      before,
      visitId,
      patientName,
    })
    if (!quiet)
      notifySaved(outcome, `${before.ingredientName}${patientName ? ` for ${patientName}` : ''} ${prepared ? 'packed' : 'moved back to waiting'}.`)
    return true
  }
  catch (err) {
    if (!quiet)
      toast.error(getApiErrorMessage(err, `Couldn't update ${before.ingredientName}.`))
    return false
  }
}

function startChange(orderId: string, visitId?: string, patientName?: string) {
  const order = ordersById.value.get(orderId)
  if (order)
    changing.value = { order, visitId, patientName }
}

function startCancel(orderId: string, visitId?: string, patientName?: string) {
  const order = ordersById.value.get(orderId)
  if (order)
    cancelling.value = { order, visitId, patientName }
}

function startRebatch(item: PharmacyOrderItem, visitId: string, patientName: string) {
  rebatching.value = {
    order: { orderId: item.orderId, medicationName: item.medicationName, quantity: item.quantity, unit: item.unitOfMeasurement || undefined },
    before: snapshotOf(item),
    visitId,
    patientName,
  }
}

function startRebatchFromHistory(order: MedicationOrder) {
  rebatching.value = {
    order: { orderId: order.id, medicationName: order.activeIngredientName, quantity: order.quantity, unit: order.unitOfMeasurement || undefined },
    before: orderSnapshot(order),
    visitId: visitByOrder.value.get(order.id),
    patientName: patientNameByOrder.value.get(order.id),
  }
}

async function handleDelete(order: MedicationOrder) {
  try {
    const outcome = await deleteOrder.mutateAsync({
      id: order.id,
      before: { ...orderSnapshot(order), status: order.status },
    })
    notifySaved(outcome, 'Order deleted.')
  }
  catch (err) {
    toast.error(getApiErrorMessage(err, "Couldn't delete the order."))
  }
}
</script>

<template>
  <div class="flex flex-col gap-4 pb-8">
    <PageHeader
      title="Orders"
      description="Pack each patient's medications into one bag, then hand it over and mark it dispensed."
      :breadcrumbs="[{ label: 'Home', to: '/' }, { label: 'Orders' }]"
    />

    <!-- One cell per view: picks the list below and shows how many are in it (the same key-figure look as everywhere). -->
    <div role="group" aria-label="Order views" class="grid grid-cols-2 gap-px border border-border bg-border sm:grid-cols-4">
      <button
        v-for="cell in cells"
        :key="cell.key"
        type="button"
        class="flex min-w-0 flex-col justify-start bg-card px-3 py-2 text-left hover:bg-accent focus-visible:bg-accent focus-visible:outline-none"
        :class="view === cell.key && 'bg-accent shadow-[inset_0_-3px_0_var(--color-primary)]'"
        :aria-pressed="view === cell.key"
        :data-orders-view="cell.key"
        @click="view = cell.key"
      >
        <StatTile :label="cell.label" :value="cell.count ?? '–'" :detail="cell.detail" :tone="cell.count === 0 ? 'muted' : 'default'" />
      </button>
    </div>

    <!-- Deep link from a patient or visit. -->
    <div
      v-if="isDeepLinked"
      class="flex flex-wrap items-center justify-between gap-2 border border-primary/40 bg-accent px-3 py-1.5 text-xs touch:text-sm"
      role="status"
    >
      <p class="flex items-center gap-1.5 font-semibold text-chrome">
        <PhFunnel class="size-4 shrink-0" aria-hidden="true" />
        Showing orders for one {{ filterVisit ? 'visit' : 'patient' }} only.
      </p>
      <Button variant="outline" size="sm" @click="clearDeepLink">
        {{ view === 'queue' ? 'Show the whole queue' : 'Show all patients' }}
      </Button>
    </div>

    <!-- The search and filters sit on top of the list they filter, as a quiet strip, so the eye goes to the orders. -->
    <div>
      <FilterBar>
        <div class="relative w-full sm:w-80">
          <PhMagnifyingGlass class="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
          <Input
            v-model="search"
            type="search"
            :aria-label="view === 'queue' ? 'Search the queue' : 'Search orders'"
            :placeholder="view === 'queue' ? 'Patient, medication, brand or diagnosis' : 'Medication, brand, instructions or remarks'"
            class="bg-card pr-8 pl-8"
          />
          <button
            v-if="search"
            type="button"
            aria-label="Clear search"
            class="absolute top-1/2 right-1.5 -translate-y-1/2 p-1 text-muted-foreground hover:text-foreground"
            @click="search = ''"
          >
            <PhX class="size-3.5" aria-hidden="true" />
          </button>
        </div>
        <template v-if="view === 'queue'">
          <NativeSelect v-model="villageCode" aria-label="Village" class="bg-card max-sm:w-full sm:w-48">
            <NativeSelectOption value="">
              All villages
            </NativeSelectOption>
            <NativeSelectOption v-for="v in villageCodes" :key="v.code" :value="v.code">
              {{ v.name }} ({{ v.code }})
            </NativeSelectOption>
          </NativeSelect>
          <label class="flex cursor-pointer items-center gap-2 text-xs font-semibold select-none touch:min-h-11 touch:text-sm">
            <input v-model="lowStockOnly" type="checkbox" class="size-4 accent-primary touch:size-5">
            Low stock only
          </label>
        </template>
        <Button v-if="hasFilters" variant="ghost" size="sm" class="text-xs touch:h-10" @click="clearFilters">
          Reset
        </Button>
        <template #count>
          <span role="status">
            <template v-if="view === 'queue' && pharmacyQueue">
              {{ shownQueue.orders }} {{ shownQueue.orders === 1 ? 'order' : 'orders' }} to dispense · {{ shownQueue.patients }} {{ shownQueue.patients === 1 ? 'patient' : 'patients' }}
            </template>
            <template v-else-if="view !== 'queue' && allOrders">
              {{ filteredHistory.length }} {{ filteredHistory.length === 1 ? 'order' : 'orders' }}
            </template>
          </span>
        </template>
      </FilterBar>

      <!-- The board: Waiting → Packed → Dispensed. -->
      <div v-if="view === 'queue'" data-orders-queue>
        <StateMessage v-if="boardLoading" kind="loading" message="Loading the dispensing queue…" class="border border-border bg-card" />
        <StateMessage v-else-if="queueError && !pharmacyQueue" kind="error" :message="describeLoadError(queueErr, 'Couldn\'t load the queue. Check the connection and reload.')" />
        <OrderBoard
          v-else
          :cards="boardCards"
          :can-prepare="canPrepare"
          :dispensing="dispensing"
          :allergy-of="allergyOf"
          :reset-key="[search, villageCode, lowStockOnly, filterPatient, filterVisit].join('|')"
          :filtered="hasFilters || isDeepLinked"
          @prepare="cardPrepare"
          @prepare-all="cardPrepareAll"
          @dispense="cardDispense"
          @dispense-all="cardDispenseAll"
          @change="cardChange"
          @cancel="cardCancel"
          @change-batch="cardChangeBatch"
        />
      </div>

      <!-- History: dispensed, cancelled or every order. The selected cell above names it, so it needs no band title of its own. -->
      <section v-else :aria-label="historyTitle" class="border border-border bg-card" data-orders-history>
        <StateMessage v-if="ordersPending && !allOrders" kind="loading" message="Loading orders…" />
        <StateMessage v-else-if="ordersError && !allOrders" kind="error" :message="describeLoadError(ordersErr, 'Couldn\'t load orders. Check the connection and reload.')" />
        <div v-else-if="filteredHistory.length === 0" class="flex flex-col items-center gap-2 px-3 py-10 text-center" role="status">
          <p class="text-xs text-muted-foreground touch:text-sm">
            {{ hasFilters || isDeepLinked ? 'No orders match' + (isDeepLinked ? ' for this ' + (filterVisit ? 'visit' : 'patient') : ' this search') + '.' : view === 'dispensed' ? 'No orders have been dispensed yet.' : view === 'cancelled' ? 'No orders have been cancelled.' : 'No orders yet.' }}
          </p>
          <Button v-if="hasFilters" variant="outline" size="sm" @click="clearFilters">
            Clear search
          </Button>
        </div>
        <OrderHistoryTable
          v-else
          :orders="visibleHistory"
          :has-actions="historyHasActions"
          :can-delete="canDelete"
          :dispensing="dispensing"
          :can-prepare="canPrepare"
          :patient-names="patientNameByOrder"
          @prepare="(order, prepared) => setPrepared(order.id, prepared, orderSnapshot(order), visitByOrder.get(order.id), patientNameByOrder.get(order.id))"
          :batches-label="view === 'dispensed' ? 'Dispensed from' : 'Batches'"
          @dispense="order => dispense(order.id, orderSnapshot(order), visitByOrder.get(order.id), patientNameByOrder.get(order.id))"
          @change="order => startChange(order.id, visitByOrder.get(order.id), patientNameByOrder.get(order.id))"
          @cancel="order => startCancel(order.id, visitByOrder.get(order.id), patientNameByOrder.get(order.id))"
          @change-batch="startRebatchFromHistory"
          @delete="handleDelete"
        />
        <InfiniteListSentinel
          v-if="filteredHistory.length > 0"
          :has-more="historyList.hasMore.value"
          :shown="visibleHistory.length"
          :total="filteredHistory.length"
          noun="orders"
          @more="historyList.showMore()"
        />
      </section>
    </div>

    <OrderDialog
      v-if="changing"
      :order="changing.order"
      :visit-id="changing.visitId"
      :patient-name="changing.patientName"
      @close="changing = null"
    />
    <CancelOrderDialog
      v-if="cancelling"
      :order="cancelling.order"
      :visit-id="cancelling.visitId"
      :patient-name="cancelling.patientName"
      @close="cancelling = null"
    />
    <ChangeBatchDialog
      v-if="rebatching"
      :order="rebatching.order"
      :before="rebatching.before"
      :visit-id="rebatching.visitId"
      :patient-name="rebatching.patientName"
      @close="rebatching = null"
    />
  </div>
</template>
