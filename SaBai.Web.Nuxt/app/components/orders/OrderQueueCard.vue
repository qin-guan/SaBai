<script setup lang="ts">
import { PhArrowsLeftRight, PhCheck, PhChecks, PhPencilSimple, PhX } from '@phosphor-icons/vue'
import { Button } from '@/components/ui/button'
import { DropdownMenuItem } from '@/components/ui/dropdown-menu'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { calculateAge } from '@/utils/patient'
import { formatVisitDate } from '@/utils/visit'
import type { MedicationOrder, PharmacyOrderItem, PharmacyPatientOrders, PharmacyVisitBundle } from '~/offline/mutations/medication'

/**
 * One patient in the pharmacist's queue: who they are (with the allergy flag),
 * and per visit the diagnoses and the pending orders, each with its quantity
 * (with the unit), the batches it will be dispensed from, the instructions and
 * its actions: Dispense (the step), Change, and Cancel in the row's "⋯" menu.
 * The page owns the writes; this only reports what was asked.
 */
const props = defineProps<{
  group: PharmacyPatientOrders
  /** The patient's record, when the patient list is loaded (photo, age, allergies, link). */
  patient?: {
    id: string
    hasPhoto?: boolean
    dateOfBirth?: string | null
    gender?: string | null
    drugAllergy?: string | null
  } | null
  /** The full orders by id (remarks, and what "Change" and "Cancel" edit). */
  orders: ReadonlyMap<string, MedicationOrder>
  /** Ids of the orders being dispensed right now. */
  dispensing: ReadonlySet<string>
  /** Pharmacy roles can tick "Prepared". */
  canPrepare?: boolean
}>()
const emit = defineEmits<{
  dispense: [order: PharmacyOrderItem, visit: PharmacyVisitBundle]
  dispenseAll: [visit: PharmacyVisitBundle]
  change: [order: PharmacyOrderItem, visit: PharmacyVisitBundle]
  cancel: [order: PharmacyOrderItem, visit: PharmacyVisitBundle]
  changeBatch: [order: PharmacyOrderItem, visit: PharmacyVisitBundle]
  prepare: [order: PharmacyOrderItem, visit: PharmacyVisitBundle, prepared: boolean]
}>()

const name = computed(() => props.group.patient.name)
const orderCount = computed(() => props.group.visits.reduce((n, v) => n + v.orders.length, 0))
const unitOf = (order: PharmacyOrderItem) => order.unitOfMeasurement || props.orders.get(order.orderId)?.unitOfMeasurement || undefined
const sex = computed(() => (props.patient?.gender === 'female' ? 'F' : props.patient?.gender === 'male' ? 'M' : ''))
</script>

<template>
  <!-- A navy rule on top and the name at section size mark where one patient ends and the next begins; the visit row and the table header below step down from it. -->
  <section class="border border-t-2 border-border border-t-chrome bg-card" :aria-label="`Orders for ${name}`" :data-queue-patient="group.patient.displayId">
    <header class="flex flex-wrap items-center gap-x-3 gap-y-1.5 border-b border-border px-3 py-2">
      <span class="flex size-10 shrink-0 overflow-hidden border border-border bg-muted [&>*]:size-full!">
        <PatientPhoto v-if="props.patient" :patient-id="props.patient.id" :has-photo="!!props.patient.hasPhoto" :size="40" alt="" />
      </span>
      <div class="min-w-0 flex-1">
        <h2 class="truncate text-base font-bold text-chrome">
          <NuxtLink v-if="props.patient" :to="paths.patientDetail(props.patient.id)" class="hover:underline">
            {{ name }}
          </NuxtLink>
          <template v-else>
            {{ name }}
          </template>
        </h2>
        <p class="flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground touch:text-sm">
          <PatientCode :id="group.patient.displayId" :village-code="group.patient.villageCode" :display-id="group.patient.displayId" />
          <span v-if="props.patient?.dateOfBirth">{{ calculateAge(props.patient.dateOfBirth) }} y{{ sex ? ` · ${sex}` : '' }}</span>
          <span>{{ orderCount }} {{ orderCount === 1 ? 'order' : 'orders' }} to dispense</span>
        </p>
      </div>
      <AllergyFlag :allergy="props.patient?.drugAllergy" />
    </header>

    <div v-for="visit in group.visits" :key="visit.visitId" class="border-b border-border last:border-b-0" :data-queue-visit="visit.visitId">
      <div class="flex flex-wrap items-center gap-x-3 gap-y-1.5 px-3 py-2">
        <h3 class="text-sm font-bold">
          Visit {{ formatVisitDate(visit.visitDate) }}
        </h3>
        <ul v-if="visit.diagnoses.length > 0" class="flex min-w-0 flex-wrap items-center gap-1" aria-label="Diagnoses">
          <li
            v-for="(diagnosis, index) in visit.diagnoses"
            :key="index"
            class="border border-border bg-muted px-1.5 py-0.5 text-xs touch:text-sm"
          >
            <span v-if="diagnosis.category" class="font-semibold text-muted-foreground">{{ diagnosis.category }}: </span>{{ diagnosis.details }}
          </li>
        </ul>
        <NuxtLink
          v-if="props.patient"
          :to="paths.consultsDetail(props.patient.id, visit.visitId)"
          class="text-xs font-semibold text-primary underline-offset-2 hover:underline touch:text-sm"
        >
          Open consult
        </NuxtLink>
        <!-- With two or more orders this is the visit's one solid call to action; each row's Dispense steps back to outline. -->
        <Button
          v-if="visit.orders.length >= 2"
          variant="success"
          size="sm"
          class="ml-auto max-sm:w-full"
          :disabled="visit.orders.some(o => props.dispensing.has(o.orderId))"
          data-dispense-all
          @click="emit('dispenseAll', visit)"
        >
          <PhChecks aria-hidden="true" /> Dispense all {{ visit.orders.length }}
        </Button>
      </div>

      <Table class="grid-table stack-table border-t border-border md:table-fixed">
        <TableHeader>
          <TableRow>
            <TableHead class="md:w-[21%] lg:w-[19%]">
              Medication
            </TableHead>
            <TableHead class="text-right md:w-24 lg:w-28">
              Quantity
            </TableHead>
            <TableHead class="md:w-[31%] lg:w-[30%]">
              Dispense from
            </TableHead>
            <TableHead>Instructions</TableHead>
            <!-- Always as wide as its buttons: Change, the "⋯" menu and Dispense in one row from xl, Dispense under the other two below. -->
            <TableHead class="text-right md:w-[9.5rem] xl:w-[16rem]">
              <span class="sr-only">Actions</span>
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          <TableRow v-for="order in visit.orders" :key="order.orderId" :data-order-id="order.orderId">
            <TableCell data-stack="title" class="font-semibold whitespace-normal">
              <span class="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                {{ order.medicationName }}
                <StockLevelBadge :low="order.isLowStock" />
              </span>
              <OrderPreparedToggle
                :prepared-at="order.preparedAt"
                :editable="!!props.canPrepare"
                :label="order.medicationName"
                @toggle="prepared => emit('prepare', order, visit, prepared)"
              />
            </TableCell>
            <TableCell data-label="Quantity" class="text-right font-bold break-words tabular-nums md:whitespace-normal">
              {{ formatQuantity(order.quantity, unitOf(order)) }}
            </TableCell>
            <TableCell data-label="Dispense from" class="whitespace-normal">
              <div class="flex flex-col items-start gap-0.5">
                <OrderAllocations :allocations="order.allocations" :unit="unitOf(order)" pending class="w-full" />
                <!-- A link, not a button: it belongs to the batches it changes and should not compete with Dispense. -->
                <Button
                  v-if="order.allocations.length > 0"
                  variant="link"
                  size="xs"
                  class="h-auto px-0 py-0.5 touch:min-h-11 touch:text-sm"
                  :aria-label="`Change batch for ${order.medicationName} for ${name}`"
                  data-change-batch-open
                  @click="emit('changeBatch', order, visit)"
                >
                  <PhArrowsLeftRight aria-hidden="true" /> Change batch
                </Button>
              </div>
            </TableCell>
            <TableCell data-label="Instructions" class="min-w-44 break-words whitespace-normal">
              <p>{{ order.dosageInstructions }}</p>
              <p v-if="props.orders.get(order.orderId)?.remarks" class="text-xs text-muted-foreground touch:text-sm">
                <span class="font-semibold">Remarks:</span> {{ props.orders.get(order.orderId)?.remarks }}
              </p>
            </TableCell>
            <TableCell data-stack="actions" class="text-right">
              <div class="flex flex-wrap items-center justify-end gap-1 xl:flex-nowrap">
                <Button
                  variant="ghost"
                  size="sm"
                  :disabled="!props.orders.get(order.orderId)"
                  :aria-label="`Change order ${order.medicationName} for ${name}`"
                  @click="emit('change', order, visit)"
                >
                  <PhPencilSimple aria-hidden="true" /> Change
                </Button>
                <RowActionsMenu :label="`More actions for ${order.medicationName} for ${name}`">
                  <DropdownMenuItem
                    variant="destructive"
                    class="touch:min-h-11 touch:text-sm"
                    :disabled="!props.orders.get(order.orderId)"
                    data-cancel-order
                    @select="emit('cancel', order, visit)"
                  >
                    <PhX aria-hidden="true" /> Cancel order
                  </DropdownMenuItem>
                </RowActionsMenu>
                <!-- The row's workflow step. Solid only when it is the visit's single order; beside "Dispense all" it is outlined. -->
                <Button
                  :variant="visit.orders.length >= 2 ? 'outline' : 'success'"
                  size="sm"
                  class="md:max-xl:w-full"
                  :class="visit.orders.length >= 2 && 'border-success/40 text-success hover:bg-success-subtle hover:text-success'"
                  :disabled="props.dispensing.has(order.orderId)"
                  :aria-label="`Dispense ${formatQuantity(order.quantity, unitOf(order))} of ${order.medicationName} for ${name}`"
                  data-dispense
                  @click="emit('dispense', order, visit)"
                >
                  <PhCheck aria-hidden="true" /> {{ props.dispensing.has(order.orderId) ? 'Dispensing…' : 'Dispense' }}
                </Button>
              </div>
            </TableCell>
          </TableRow>
        </TableBody>
      </Table>
    </div>
  </section>
</template>
