<script setup lang="ts">
import { computed, ref } from 'vue'
import { useMutation, useQueryClient } from '@tanstack/vue-query'
import {
  saBaiAPIEndpointsOrdersUpdatePatchEndpointMutationOptions,
  saBaiAPIEndpointsPharmacyOrdersGetEndpointQueryKey,
} from '#classic/sdk-hooks'
import { apiConfig } from '~/classic/lib/api/config'
import { getApiErrorMessage } from '~/classic/lib/api/errors'
import type { ResolvedOrderStatus } from '~/classic/lib/constants/order'
import toast from '~/classic/lib/toast'
import {
  allocationBrands,
  formatExpiry,
  type PendingOrder,
} from '~/classic/lib/utils/pendingOrders'
import { TextNodes } from '~/classic/components/scanFace/textNodes'
import RejectConfirmModal from './RejectConfirmModal.vue'

/**
 * One pending prescription with buttons to approve (dispense its reserved
 * stock) or reject it (cancel it, returning its reserved stock to the shelf).
 * Rejecting asks for confirmation first.
 */
const props = defineProps<{ order: PendingOrder }>()

const isConfirmingReject = ref(false)
const setIsConfirmingReject = (value: boolean) => {
  isConfirmingReject.value = value
}
const queryClient = useQueryClient()
const resolve = useMutation({
  ...saBaiAPIEndpointsOrdersUpdatePatchEndpointMutationOptions(apiConfig),
  onSuccess: (_, { body }) => {
    toast.success(
      (body.status as ResolvedOrderStatus) === 'DISPENSED'
        ? 'Order approved'
        : 'Order rejected',
    )
  },
  onError: (error) =>
    toast.error(getApiErrorMessage(error, 'The order could not be updated.')),
  // Refresh on error too: a conflict means the list is stale.
  onSettled: async () => {
    setIsConfirmingReject(false)
    await Promise.all([
      queryClient.invalidateQueries({
        queryKey: saBaiAPIEndpointsPharmacyOrdersGetEndpointQueryKey(),
      }),
      queryClient.invalidateQueries({
        predicate: ({ queryKey }) =>
          (queryKey[0] as { url?: string } | undefined)?.url?.startsWith(
            '/medication-stock',
          ) ?? false,
      }),
    ])
  },
})
const resolveIsPending = resolve.isPending

const setStatus = (status: ResolvedOrderStatus) =>
  resolve.mutate({ path: { id: props.order.orderId }, body: { status } })

const medication = computed(
  () => props.order.medicationName || 'Unknown medication',
)
// An order can draw on several brands of the same active ingredient.
const brands = computed(() => allocationBrands(props.order))
const unit = computed(() =>
  props.order.unitOfMeasurement ? ` ${props.order.unitOfMeasurement}` : '',
)
</script>

<template>
  <li class="flex items-center justify-between gap-4 py-3 first:pt-0 last:pb-0">
    <div class="min-w-0 space-y-1 whitespace-normal text-sm text-slate-700">
      <p class="font-semibold text-slate-900"><TextNodes :parts="brands.length > 0 ? [medication, ` (${brands.join(', ')})`] : [medication]" /></p>
      <ul v-if="order.allocations.length > 0" class="space-y-0.5">
        <li v-for="item in order.allocations" :key="item.stockId">
          <p><TextNodes :parts="['Expiry: ', formatExpiry(item.expiry)]" /></p>
          <p><TextNodes :parts="['Location: ', item.location]" /></p>
          <p><TextNodes :parts="['Quantity: ', String(item.quantity), unit]" /></p>
        </li>
      </ul>
      <p v-else class="text-slate-500"><TextNodes :parts="['No stock reserved - ', String(order.quantity), unit]" /></p>
      <p v-if="order.isLowStock" class="text-amber-700">Low stock</p>
      <p>
        <span class="font-semibold text-slate-900">Dosage instruction:</span>{{ ' ' }}{{ order.dosageInstructions }}
      </p>
    </div>
    <div class="flex shrink-0 gap-2">
      <button
        type="button"
        :aria-label="`Approve ${medication}`"
        title="Approve"
        :disabled="resolveIsPending"
        class="rounded-lg bg-emerald-600 p-3 text-white transition hover:bg-emerald-700 disabled:cursor-wait disabled:opacity-50"
        @click="setStatus('DISPENSED')"
      >
        Approve
      </button>
      <button
        type="button"
        :aria-label="`Reject ${medication}`"
        title="Reject"
        :disabled="resolveIsPending"
        class="rounded-lg bg-red-600 p-3 text-white transition hover:bg-red-700 disabled:cursor-wait disabled:opacity-50"
        @click="setIsConfirmingReject(true)"
      >
        Reject
      </button>
    </div>
    <RejectConfirmModal
      v-if="isConfirmingReject"
      :medication="medication"
      :quantity="`${order.quantity}${unit}`"
      :dosageInstructions="order.dosageInstructions"
      :isRejecting="resolveIsPending"
      :onCancel="() => setIsConfirmingReject(false)"
      :onConfirm="() => setStatus('CANCELLED')"
    />
  </li>
</template>
