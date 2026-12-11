<script setup lang="ts">
import { computed, h, ref, type FunctionalComponent } from 'vue'
import { useQuery } from '@tanstack/vue-query'
import { saBaiAPIEndpointsReferralsListByConsultGetEndpointQueryOptions } from '#classic/sdk-hooks'
import type { SaBaiAPIEndpointsOrdersListGetResponse } from '@sabai/sdk/types'
import toast from '~/classic/lib/toast'
import { TextNodes } from '~/classic/components/scanFace/textNodes'
import { HiOutlinePencilSquare, HiOutlinePlus } from '~/classic/icons'
import type { ConsultDto } from '~/classic/lib/mappers/consult.mapper'
import { isReferred } from '~/classic/lib/constants/referralCategories'
import { apiConfig } from '~/classic/lib/api/config'
import { formatVisitDate } from '~/classic/lib/utils/visit'
import ConsultReferralModal from './ConsultReferralModal.vue'

/**
 * A single labelled block of read-only consult text. Renders nothing when the
 * value is empty so blank optional fields don't clutter the card.
 */
const Field: FunctionalComponent<{ label: string; value?: string | null }> = ({
  label,
  value,
}) => {
  if (!value) return null
  return h('div', [
    h('p', { class: 'text-xs font-semibold uppercase tracking-wide text-slate-400' }, label),
    h('p', { class: 'whitespace-pre-wrap break-words text-sm text-slate-700' }, value),
  ])
}
Field.props = ['label', 'value']

const LOCKED_REASON =
  'This consult can no longer be edited (24-hour window has passed).'

/**
 * A card for one saved consult: its date, notes, and diagnoses. The Edit
 * button is greyed out (and explains why on click) once the API reports the
 * consult as locked (`isEditLocked`, its 24-hour edit window has passed).
 * Add Referral starts a referral from the consult at any time: a referral is
 * its own record, so the edit window does not apply.
 */
const props = defineProps<{
  consult: ConsultDto
  orders: SaBaiAPIEndpointsOrdersListGetResponse[]
  editingId: string | null
  onEdit: (consult: ConsultDto) => void
}>()

const { data: referralsData } = useQuery(
  computed(() =>
    saBaiAPIEndpointsReferralsListByConsultGetEndpointQueryOptions(
      { path: { consultId: props.consult.id } },
      apiConfig,
    ),
  ),
)
const referrals = computed(() => referralsData.value ?? [])
const referralModalIsOpen = ref(false)
const editable = computed(() => !props.consult.isEditLocked)
const isBeingEdited = computed(() => props.editingId === props.consult.id)

const handleEdit = () =>
  editable.value ? props.onEdit(props.consult) : toast.error(LOCKED_REASON)
</script>

<template>
  <article
    :class="[
      'space-y-3 rounded-lg border p-4',
      isBeingEdited ? 'border-emerald-400' : 'border-slate-200',
    ]"
  >
    <ConsultReferralModal
      v-if="referralModalIsOpen"
      :consult="consult"
      :onClose="() => (referralModalIsOpen = false)"
    />
    <div class="flex items-center justify-between">
      <p class="text-xs font-medium text-slate-400">
        {{ formatVisitDate(new Date(consult.date)) }}
      </p>
      <div class="flex items-center gap-1">
      <button
        type="button"
        title="Add a referral to this consult"
        class="inline-flex cursor-pointer items-center gap-1 rounded p-1 text-sm text-slate-500 transition hover:bg-slate-100 hover:text-slate-700"
        @click="referralModalIsOpen = true"
      >
        <HiOutlinePlus class="h-4 w-4" />
        Add Referral
      </button>
      <button
        type="button"
        :title="editable ? 'Edit consult' : LOCKED_REASON"
        :aria-disabled="!editable"
        :class="[
          'inline-flex items-center gap-1 rounded p-1 text-sm transition',
          editable
            ? 'cursor-pointer text-slate-500 hover:bg-slate-100 hover:text-slate-700'
            : 'cursor-not-allowed text-slate-300',
        ]"
        @click="handleEdit"
      >
        <HiOutlinePencilSquare class="h-4 w-4" />
        Edit
      </button>
      </div>
    </div>
    <Field label="Past Medical History" :value="consult.pastMedicalHistory" />
    <Field label="Consultation" :value="consult.consultation" />

    <div v-if="consult.diagnoses.length > 0">
      <p class="text-xs font-semibold uppercase tracking-wide text-slate-400">
        Diagnoses
      </p>
      <ul class="mt-1 space-y-1">
        <li v-for="d in consult.diagnoses" :key="d.id" class="break-words text-sm text-slate-700">
          <span class="font-medium"><TextNodes :parts="[d.category ?? '-', ':']" /></span><TextNodes :parts="[' ', d.details]" />
        </li>
      </ul>
    </div>

    <Field label="Plan" :value="consult.treatmentPlan" />
    <Field label="Remarks" :value="consult.remarks" />

    <!-- Read-only prescriptions placed against a consult. -->
    <div v-if="orders.length !== 0">
      <p class="text-xs font-semibold uppercase tracking-wide text-slate-400">
        Orders
      </p>
      <ul class="mt-1 space-y-2">
        <li v-for="order in orders" :key="order.id" class="break-words text-sm text-slate-700">
          <p>
            <span class="font-medium">{{ order.activeIngredientName || 'Unknown medication' }}</span><TextNodes :parts="[' — ', 'Qty: ', String(order.quantity), order.unitOfMeasurement ? ` ${order.unitOfMeasurement}` : '', ' · ', order.status]" />
          </p>
          <p class="text-slate-600">{{ order.dosageInstructions }}</p>
        </li>
      </ul>
    </div>

    <!-- Read-only referrals raised from a consult. -->
    <div v-if="referrals.length !== 0">
      <p class="text-xs font-semibold uppercase tracking-wide text-slate-400">
        Referral
      </p>
      <ul class="mt-1 space-y-2">
        <li
          v-for="referral in referrals"
          :key="referral.id"
          class="break-words text-sm text-slate-700"
        >
          <p>
            <span class="font-medium">{{ referral.referredFor }}</span><TextNodes :parts="[' · ', referral.referralState]" />
          </p>
          <p v-if="referral.referralSummary" class="text-slate-600">{{ referral.referralSummary }}</p>
          <p v-if="referral.referralNotes" class="whitespace-pre-wrap text-slate-600">{{ referral.referralNotes }}</p>
        </li>
      </ul>
    </div>

    <!-- Fallback while no referral record is listed for this consult. -->
    <template v-if="referrals.length === 0 && isReferred(consult.referredFor)">
      <Field label="Referred For" :value="consult.referredFor" />
      <Field label="Referral Summary" :value="consult.referralSummary" />
      <Field label="Referral Notes" :value="consult.referralNotes" />
    </template>
  </article>
</template>
