<script setup lang="ts">
import { nextTick, ref } from 'vue'
import { useMutation, useQueryClient } from '@tanstack/vue-query'
import { saBaiAPIDomainStockStatus } from '@sabai/sdk/types'
import {
  saBaiAPIEndpointsMedicationStockSplitsPostEndpointMutationOptions,
  saBaiAPIEndpointsMedicationStockWithBrandGetEndpointQueryKey,
} from '#classic/sdk-hooks'
import Modal from '~/classic/components/interactive/Modal.vue'
import Button from '~/classic/components/interactive/Button/Button.vue'
import ModalToast from '~/classic/components/interactive/ModalToast.vue'
import { apiConfig } from '~/classic/lib/api/config'
import { getApiErrorMessage } from '~/classic/lib/api/errors'
import toast from '~/classic/lib/toast'
import { validateSplits } from '~/classic/lib/utils/medication-stock'
import type {
  MedicationStockWithBrandAndActiveIngredient,
  StockStatus,
} from '~/classic/types/medication-stock'

const props = defineProps<{
  onClose: () => void
  stock: MedicationStockWithBrandAndActiveIngredient
}>()

const splits = ref<MedicationStockWithBrandAndActiveIngredient[]>([])
const setSplits = (next: MedicationStockWithBrandAndActiveIngredient[]) => {
  splits.value = next
}

const stockStatuses = Object.values(saBaiAPIDomainStockStatus)

function removeSplit(remove: number) {
  setSplits(splits.value.filter((item, index) => index !== remove))
}

const queryClient = useQueryClient()

const splitMutation = useMutation({
  ...saBaiAPIEndpointsMedicationStockSplitsPostEndpointMutationOptions(
    apiConfig,
  ),
  onSuccess: () => {
    toast.success('Successfully split!')
    queryClient.invalidateQueries({
      queryKey: saBaiAPIEndpointsMedicationStockWithBrandGetEndpointQueryKey(),
    })
    props.onClose()
  },
  onError: (err) => {
    console.error(err)
    toast.error(
      getApiErrorMessage(err, 'An error occurred while splitting stock.'),
      { toasterId: 'modal' },
    )
  },
})
const splitIsPending = splitMutation.isPending

function updateSplit(index: number, patch: object) {
  const newSplits = splits.value.map((item, itemIndex) =>
    itemIndex === index
      ? {
          ...item,
          ...patch,
        }
      : item,
  )

  setSplits(newSplits)
}

/**
 * The fields are controlled: after a change the element shows what the state
 * holds (e.g. a quantity that parses to NaN empties the field), as in React.
 */
function onControlledChange(
  event: Event,
  index: number,
  toPatch: (value: string) => object,
  read: (split: MedicationStockWithBrandAndActiveIngredient) => string,
) {
  const element = event.target as HTMLInputElement | HTMLSelectElement
  updateSplit(index, toPatch(element.value))
  void nextTick(() => {
    const split = splits.value[index]
    if (!split || !element.isConnected) return
    const expected = read(split)
    if (element.value !== expected) element.value = expected
  })
}

/**
 * React keeps a controlled `<select>` on its `value` after every render; a
 * `:value` binding would also add a `value` attribute React does not render.
 */
function bindSelect(element: HTMLSelectElement | null, value: string) {
  if (element && element.value !== value) {
    element.value = value
  }
}

function handleSubmit() {
  const payload = splits.value.map((split) => ({
    location: split.location,
    stockStatus: split.stockStatus,
    quantity: split.quantity,
    remarks: split.remarks ?? undefined,
  }))

  const validationResults = validateSplits(
    payload,
    props.stock.availableQuantity,
    props.stock.reservedQuantity,
  )

  if (validationResults.success) {
    splitMutation.mutate({
      path: { id: props.stock.id },
      body: { splits: payload },
    })
    return
  }

  toast.error(validationResults.message, { toasterId: 'modal' })
}
</script>

<template>
  <Modal :onClose="onClose">
    <h2 class="text-xl font-bold mb-4">Split Stock</h2>
    <ModalToast />
    <h3 class="text-l font-bold mb-4">Parent stock details</h3>
    <table>
      <tbody>
        <tr>
          <td>Location:</td>
          <td>{{ stock.location }}</td>
        </tr>
        <tr>
          <td>Active Ingredient:</td>
          <td>{{ stock.ingredientName }}</td>
        </tr>
        <tr>
          <td>Brand Name:</td>
          <td>{{ stock.brandName }}</td>
        </tr>
        <tr>
          <td>Quantity:</td>
          <td>{{ stock.quantity }}</td>
        </tr>
        <tr>
          <td>Reserved for pending orders:</td>
          <td>{{ stock.reservedQuantity }}</td>
        </tr>
        <tr>
          <td>Available to split:</td>
          <td>{{ stock.availableQuantity }}</td>
        </tr>
        <tr>
          <td>Status:</td>
          <td>{{ stock.stockStatus }}</td>
        </tr>
        <tr>
          <td>Remarks:</td>
          <td>
            <template v-if="stock.remarks">{{ stock.remarks }}</template>
            <span v-else class="text-sm text-gray-500">No remarks added</span>
          </td>
        </tr>
      </tbody>
    </table>
    <h3 class="text-l font-bold mb-4 mt-4">Child stock details</h3>
    <template v-if="splits.length === 0">No splits added, add a split to begin.</template>
    <table v-if="splits.length > 0">
      <thead class="text-center">
        <tr>
          <th>#</th>
          <th>Location</th>
          <th>Status</th>
          <th>Qty</th>
          <th>Remarks</th>
          <th class="pl-2">-</th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="(split, index) in splits" :key="`${split.id}-${index}`">
          <td>{{ index + 1 }}</td>
          <td>
            <input
              type="text"
              :value="split.location ? split.location : ''"
              class="text-right"
              @input="
                onControlledChange(
                  $event,
                  index,
                  (value) => ({ location: value }),
                  (s) => (s.location ? s.location : ''),
                )
              "
            />
          </td>
          <td>
            <select
              :ref="(element) => bindSelect(element as HTMLSelectElement | null, split.stockStatus!)"
              @change="
                onControlledChange(
                  $event,
                  index,
                  (value) => ({ stockStatus: value as StockStatus }),
                  (s) => s.stockStatus!,
                )
              "
            >
              <option v-for="status in stockStatuses" :key="status">{{ status }}</option>
            </select>
          </td>
          <td>
            <input
              type="number"
              :value="split.quantity"
              min="1"
              class="text-right"
              @input="
                updateSplit(index, {
                  quantity: parseInt(($event.target as HTMLInputElement).value),
                })
              "
            />
          </td>
          <td>
            <input
              type="text"
              :value="split.remarks ? split.remarks : ''"
              @input="
                onControlledChange(
                  $event,
                  index,
                  (value) => ({ remarks: value }),
                  (s) => (s.remarks ? s.remarks : ''),
                )
              "
            />
          </td>
          <td class="pl-2">
            <button @click="removeSplit(index)">-</button>
          </td>
        </tr>
      </tbody>
    </table>
    <Button
      title="Add Split"
      colour="indigo"
      :onClick="() => setSplits([...splits, stock])"
      className="my-4"
    />
    <Button
      title="Confirm"
      colour="emerald"
      :onClick="handleSubmit"
      :disabled="splitIsPending"
    />
  </Modal>
</template>
