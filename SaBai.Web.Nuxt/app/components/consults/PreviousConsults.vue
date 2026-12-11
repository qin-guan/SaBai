<script setup lang="ts">
import { PhLockSimple, PhPencilSimple, PhPlus, PhX } from '@phosphor-icons/vue'
import { Button } from '@/components/ui/button'
import type { SaBaiAPIEndpointsPatientsVisitsGetItem } from '@sabai/sdk/types'
import type { PatientDetail } from '~/composables/usePatientData'
import type { CreateOrderContext, MedicationOrder } from '~/offline/mutations/medication'
import { ORDER_ROLES } from '~/offline/mutations/medication'
import type { CreateReferralContext } from '~/offline/mutations/referrals'
import { REFERRAL_WORK_ROLES } from '~/offline/mutations/referrals'
import type { VisitConsult } from '~/offline/mutations/visitRecords'

/**
 * The consults already saved for this visit (a visit can accumulate several),
 * shown beside the consult form. This is the one place a saved consult is shown:
 * each has its Amend action here (the form loads it), its referrals and its
 * medication orders. A referral can be started from a saved consult (staff who
 * work on referrals), and an order can be added to one; a pending order can
 * still be changed or cancelled, dispensed and cancelled orders are read-only.
 * A reference panel (grey header), so it steps back from the form it sits
 * beside; it stays open by default because its Amend buttons are how a saved
 * consult is changed.
 */
const props = defineProps<{
  visitId: string
  highlightConsultId?: string | null
  patient?: PatientDetail
  visit?: SaBaiAPIEndpointsPatientsVisitsGetItem
  /** The consult the form is amending, if any. */
  amendingId?: string | null
  /** False while the form holds unsaved input, so an amend cannot replace it. */
  canAmend?: boolean
}>()
const emit = defineEmits<{ amend: [consult: VisitConsult] }>()
const { data, isLoading } = useVisitConsults(() => props.visitId)
const consults = computed(() => data.value ?? [])

const { user } = useCurrentUser()
const canOrder = computed(() => !!user.value?.roles.some(r => ORDER_ROLES.includes(r)))
const canRefer = computed(() => !!user.value?.roles.some(r => REFERRAL_WORK_ROLES.includes(r)))

const { data: allOrders } = useOrders(undefined, { enabled: canOrder })
const ordersByConsultId = computed(() => {
  const map = new Map<string, MedicationOrder[]>()
  if (!canOrder.value)
    return map
  for (const o of allOrders.value ?? []) {
    const list = map.get(o.consultId) ?? []
    list.push(o)
    map.set(o.consultId, list)
  }
  return map
})

const { data: availability } = useIngredientAvailability({ enabled: canOrder })
const unitOf = (ingredientId: string) => availability.value?.find(a => a.ingredientId === ingredientId)?.unitOfMeasurement

const adding = ref<string | null>(null)
const referring = ref<VisitConsult | null>(null)
const changing = ref<MedicationOrder | null>(null)
const cancelling = ref<MedicationOrder | null>(null)

const orderContext = computed<CreateOrderContext | undefined>(() => {
  const { patient, visit } = props
  if (!patient || !visit)
    return undefined
  return {
    patientId: patient.id,
    patientDisplayId: patient.displayId,
    patientName: patient.name,
    villageCode: visit.villageCode ?? patient.villageCode ?? null,
    visitId: visit.id,
    visitDate: visit.date,
    diagnoses: [],
    isLowStock: false,
  }
})

/** Lets a referral made offline show in the referral list at once (the consult's doctor and date). */
function referralContext(consult: VisitConsult): CreateReferralContext | undefined {
  const { patient, visit } = props
  if (!patient || !visit)
    return undefined
  return {
    patientId: patient.id,
    patientName: patient.name,
    hasPhoto: patient.hasPhoto,
    villageCodeId: visit.villageCodeId,
    villageCode: visit.villageCode,
    villageColorHex: visit.villageColorHex,
    doctorId: consult.doctorId,
    doctorNickname: consult.doctorNickname,
    consultDate: consult.date,
    patientDateOfBirth: patient.dateOfBirth,
    patientGender: patient.gender,
    patientContactNo: patient.contactNo,
  }
}

const hasHighlightedConsult = computed(() =>
  !!props.highlightConsultId && consults.value.some(c => c.id === props.highlightConsultId),
)

const consultRefs = ref<Record<string, HTMLElement | null>>({})
function setConsultRef(id: string, el: Element | ComponentPublicInstance | null) {
  consultRefs.value[id] = el instanceof HTMLElement ? el : null
}

watch(
  [consults, () => props.highlightConsultId],
  async ([, targetId]) => {
    if (!targetId)
      return
    await nextTick()
    consultRefs.value[targetId]?.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
  },
  { immediate: true },
)


const fields = [
  { key: 'pastMedicalHistory', label: 'Past medical history' },
  { key: 'consultation', label: 'Consultation' },
] as const
const trailing = [
  { key: 'treatmentPlan', label: 'Plan' },
  { key: 'remarks', label: 'Remarks' },
] as const
</script>

<template>
  <StateMessage v-if="isLoading" kind="loading" message="Loading consults for this visit..." />
  <AppPanel
    v-else-if="consults.length > 0"
    id="visit-consults"
    :title="`Consults for this visit (${consults.length})`"
    tone="reference"
    collapsible
    default-open
    :force-open="hasHighlightedConsult || !!props.amendingId"
    collapse-key="previous-consults"
    flush
  >
    <article
      v-for="consult in consults"
      :id="`consult-${consult.id}`"
      :key="consult.id"
      :ref="(el) => setConsultRef(consult.id, el)"
      :aria-label="`Consult from ${formatVisitDate(consult.date)}`"
      class="flex flex-col gap-2 border-b border-border px-3 py-2 last:border-b-0 scroll-mt-28 transition-colors"
      :class="[
        consult.id === props.amendingId && 'border-l-4 border-l-warning bg-warning-subtle/60',
        consult.id !== props.amendingId && consult.id === props.highlightConsultId && 'border-l-4 border-l-primary bg-accent/40',
      ]"
    >
      <div class="flex flex-wrap items-start justify-between gap-2">
        <div class="min-w-0">
          <p class="text-sm font-semibold">
            {{ formatVisitDate(consult.date) }}
          </p>
          <p v-if="consult.doctorNickname" class="text-xs text-muted-foreground touch:text-sm">
            Dr. {{ consult.doctorNickname }}
          </p>
          <div
            v-if="consult.id === props.amendingId || consult.id === props.highlightConsultId || consult.isEditLocked"
            class="mt-1 flex flex-wrap items-center gap-1.5"
          >
            <StatusBadge v-if="consult.id === props.amendingId" tone="warning">
              Being edited
            </StatusBadge>
            <StatusBadge v-if="consult.id === props.highlightConsultId" tone="info">
              Referred consult
            </StatusBadge>
            <span
              v-if="consult.isEditLocked"
              class="inline-flex items-center gap-1 text-xs text-muted-foreground touch:text-sm"
            >
              <PhLockSimple aria-hidden="true" /> Locked: over 24 hours old
            </span>
          </div>
        </div>
        <div class="flex shrink-0 items-center gap-2">
          <Button
            v-if="props.canAmend !== false && !consult.isEditLocked && consult.id !== props.amendingId"
            size="sm"
            variant="outline"
            type="button"
            class="touch:h-9"
            :aria-label="`Amend the consult from ${formatVisitDate(consult.date)}`"
            @click="emit('amend', consult)"
          >
            <PhPencilSimple aria-hidden="true" /> Amend
          </Button>
          <ConsultPdfLink :consult-id="consult.id" size="sm" />
        </div>
      </div>
      <template v-for="f in fields" :key="f.key">
        <div v-if="consult[f.key]">
          <p class="text-xs font-semibold text-muted-foreground touch:text-sm">
            {{ f.label }}
          </p>
          <p class="whitespace-pre-wrap break-words">
            {{ consult[f.key] }}
          </p>
        </div>
      </template>
      <div v-if="consult.diagnoses.length > 0">
        <p class="text-xs font-semibold text-muted-foreground touch:text-sm">
          Diagnoses
        </p>
        <ul class="mt-0.5 flex flex-col gap-0.5">
          <li v-for="d in consult.diagnoses" :key="d.id" class="break-words">
            <span class="font-semibold">{{ d.category ?? '-' }}:</span> {{ d.details }}
          </li>
        </ul>
      </div>
      <div v-if="canRefer" class="flex flex-col gap-1.5 border-t border-border pt-2">
        <div class="flex items-center justify-between gap-2">
          <p class="text-xs font-semibold text-muted-foreground touch:text-sm">
            Referrals
          </p>
          <Button size="sm" variant="add" type="button" :aria-label="`Add a referral to the consult from ${formatVisitDate(consult.date)}`" @click="referring = consult">
            <PhPlus aria-hidden="true" /> Add referral
          </Button>
        </div>
        <ConsultReferrals
          :consult-id="consult.id"
          :referred-for="consult.referredFor"
          :referral-summary="consult.referralSummary"
          :referral-notes="consult.referralNotes"
        />
      </div>
      <ConsultReferrals
        v-else
        :consult-id="consult.id"
        :referred-for="consult.referredFor"
        :referral-summary="consult.referralSummary"
        :referral-notes="consult.referralNotes"
      />
      <div v-if="canOrder" class="flex flex-col gap-1.5 border-t border-border pt-2">
        <div class="flex items-center justify-between gap-2">
          <p class="text-xs font-semibold text-muted-foreground touch:text-sm">
            Medication orders
          </p>
          <div class="flex items-center gap-2">
            <NuxtLink
              v-if="ordersByConsultId.get(consult.id)?.some(o => o.status === 'PENDING')"
              :to="paths.orders({ visit: props.visitId })"
              class="text-xs font-medium text-primary underline hover:text-primary/80 touch:text-sm"
            >
              Pharmacy queue →
            </NuxtLink>
            <Button size="sm" variant="add" type="button" :aria-label="`Add a medication order to the consult from ${formatVisitDate(consult.date)}`" @click="adding = consult.id">
              <PhPlus aria-hidden="true" /> Add order
            </Button>
          </div>
        </div>
        <ul v-if="ordersByConsultId.get(consult.id)?.length" class="flex flex-col gap-1.5">
          <li
            v-for="order in ordersByConsultId.get(consult.id)"
            :key="order.id"
            class="flex flex-col gap-1 border border-border bg-stripe p-2 text-xs touch:text-sm"
            :data-order-status="order.status"
          >
            <div class="flex flex-wrap items-center justify-between gap-2">
              <div class="min-w-0">
                <span class="font-semibold">{{ order.activeIngredientName }}</span>
                <span class="tabular-nums"> · {{ formatQuantity(order.quantity, unitOf(order.medicationActiveIngredientId)) }}</span>
              </div>
              <div class="flex items-center gap-1">
                <OrderStatusBadge :status="order.status" />
                <template v-if="order.status === 'PENDING'">
                  <Button size="sm" variant="ghost" type="button" :aria-label="`Change order ${order.activeIngredientName}`" @click="changing = order">
                    <PhPencilSimple aria-hidden="true" /> Change
                  </Button>
                  <Button size="sm" variant="ghost" class="text-destructive" type="button" :aria-label="`Cancel order ${order.activeIngredientName}`" @click="cancelling = order">
                    <PhX aria-hidden="true" /> Cancel
                  </Button>
                </template>
              </div>
            </div>
            <p v-if="order.dosageInstructions" class="text-muted-foreground">
              {{ order.dosageInstructions }}
            </p>
            <p v-if="order.remarks" class="italic text-muted-foreground">
              Remarks: {{ order.remarks }}
            </p>
            <p v-if="order.status === 'DISPENSED' && order.dispensedAt" class="text-muted-foreground">
              Dispensed {{ formatVisitDate(order.dispensedAt) }}
            </p>
          </li>
        </ul>
        <p v-else class="text-xs text-muted-foreground touch:text-sm">
          No medication ordered.
        </p>
      </div>

      <template v-for="f in trailing" :key="f.key">
        <div v-if="consult[f.key]">
          <p class="text-xs font-semibold text-muted-foreground touch:text-sm">
            {{ f.label }}
          </p>
          <p class="whitespace-pre-wrap break-words">
            {{ consult[f.key] }}
          </p>
        </div>
      </template>
    </article>
  </AppPanel>
  <ConsultReferralDialog
    v-if="referring"
    :consult="referring"
    :context="referralContext(referring)"
    @close="referring = null"
  />
  <OrderDialog
    v-if="adding"
    :consult-id="adding"
    :context="orderContext"
    :visit-id="props.visitId"
    :patient-name="props.patient?.name"
    @close="adding = null"
  />
  <OrderDialog
    v-if="changing"
    :order="changing"
    :visit-id="props.visitId"
    :patient-name="props.patient?.name"
    @close="changing = null"
  />
  <CancelOrderDialog
    v-if="cancelling"
    :order="cancelling"
    :unit="unitOf(cancelling.medicationActiveIngredientId)"
    :visit-id="props.visitId"
    :patient-name="props.patient?.name"
    @close="cancelling = null"
  />
</template>
