<script setup lang="ts">
// The `Row` component of `pages/medication-stock/index.tsx`.
import { computed, watchEffect, ref } from 'vue'
import { useMutation, useQueryClient } from '@tanstack/vue-query'
import {
  saBaiAPIEndpointsMedicationStockUpdatePatchEndpointMutationOptions,
  saBaiAPIEndpointsMedicationStockWithBrandGetEndpointQueryKey,
} from '#classic/sdk-hooks'
import Button from '~/classic/components/interactive/Button/Button.vue'
import EditableCell from '~/classic/components/interactive/EditableCell.vue'
import RHFDropdown from '~/classic/components/interactive/RHF/RHFDropdown.vue'
import TableCell from '~/classic/components/TableCell.vue'
import TableRow from '~/classic/components/TableRow.vue'
import { apiConfig } from '~/classic/lib/api/config'
import { getApiErrorMessage } from '~/classic/lib/api/errors'
import {
  FormProvider,
  useForm,
  type SubmitHandler,
} from '~/classic/lib/form'
import toast from '~/classic/lib/toast'
import { stockMedicineDisplay } from '~/classic/lib/utils/medication-stock'
import {
  stockStatusDropdown,
  type MedicationStockWithBrandAndActiveIngredient,
  type StockStatus,
} from '~/classic/types/medication-stock'

// Only able to edit location, stockStatus and remarks.
// All other fields are locked from editing.
type EditFormFields = {
  id: string
  location: string
  stockStatus: StockStatus
  remarks: string
}

const props = defineProps<{
  item: MedicationStockWithBrandAndActiveIngredient
  setSplittingStock: (
    value: MedicationStockWithBrandAndActiveIngredient | null,
  ) => void
}>()

const isEditing = ref<boolean>(false)
const setIsEditing = (value: boolean) => {
  isEditing.value = value
}
const form = useForm<EditFormFields>(() => ({
  values: {
    id: props.item.id,
    location: props.item.location,
    stockStatus: props.item.stockStatus,
    remarks: props.item.remarks ?? '',
  },
}))

// React reads `isDirty` on every render, which keeps the form subscribed to it.
const isDirty = computed(() => form.formState.isDirty)
watchEffect(() => void isDirty.value)
const display = computed(() =>
  stockMedicineDisplay(props.item.ingredientName, props.item.remarks),
)

// Expired batches are skipped when orders reserve stock, so flag them.
// The time is read once on mount, as render must not read the clock.
const now = Date.now()
const isExpired = computed(() => new Date(props.item.expiry).getTime() < now)

const queryClient = useQueryClient()

const updateMutation = useMutation({
  ...saBaiAPIEndpointsMedicationStockUpdatePatchEndpointMutationOptions(
    apiConfig,
  ),
  onSuccess: () => {
    toast.success('Successfully updated!')
    queryClient.invalidateQueries({
      queryKey: saBaiAPIEndpointsMedicationStockWithBrandGetEndpointQueryKey(),
    })
    form.reset()
    setIsEditing(false)
  },
  onError: (err) => {
    console.error(err)
    toast.error(
      getApiErrorMessage(
        err,
        'An error has occurred while updating the stock. Refresh and try again.',
      ),
    )
  },
})
const updateIsPending = updateMutation.isPending

const handleSubmit: SubmitHandler<EditFormFields> = async (data) => {
  if (isDirty.value) {
    updateMutation.mutate({
      path: { id: data.id },
      body: {
        location: data.location,
        stockStatus: data.stockStatus,
        remarks: data.remarks,
      },
    })
  } else {
    toast.error('No fields changed!')
  }
}

const save = () => {
  form.handleSubmit(handleSubmit)()
}
const cancel = () => {
  setIsEditing(false)
  form.reset()
}
</script>

<template>
  <TableRow :className="item.isLowStock ? 'bg-red-50 hover:!bg-red-100' : ''">
    <FormProvider v-bind="form">
      <TableCell>
        <span class="text-sm font-medium text-slate-900">{{ display.name }}</span>
      </TableCell>
      <TableCell>
        <span class="text-sm font-medium text-slate-900">{{ item.brandName }}</span>
      </TableCell>
      <TableCell>
        <span class="text-sm font-medium text-slate-900">
          <EditableCell
            :isEditing="isEditing"
            name="location"
            type="text"
            :value="form.getValues().location"
            label=""
            :registerOptions="{
              required: true,
            }"
          />
        </span>
      </TableCell>
      <TableCell>
        <span class="text-sm font-medium text-slate-900">{{ item.quantity }}</span>
      </TableCell>
      <TableCell>
        <span class="text-sm font-medium text-slate-500">{{ item.reservedQuantity }}</span>
      </TableCell>
      <TableCell>
        <span class="text-sm font-semibold text-slate-900">{{ item.availableQuantity }}</span>
      </TableCell>
      <!-- `relative` keeps the sr-only text inside the cell. -->
      <TableCell className="relative">
        <span
          :class="[
            'text-sm',
            isExpired ? 'font-bold text-red-700' : 'font-medium text-slate-900',
          ]"
        >{{ new Date(item.expiry).toLocaleDateString() }}<span v-if="isExpired" class="sr-only">{{ ' (expired)' }}</span></span>
      </TableCell>
      <TableCell>
        <span class="text-sm font-medium text-slate-900">
          <RHFDropdown
            v-if="isEditing && item.reservedQuantity === 0"
            name="stockStatus"
            label=""
            :dropdownOptions="stockStatusDropdown"
          />
          <span
            v-else-if="isEditing"
            title="The status stays active while units are reserved for pending orders."
          >{{ `${form.getValues().stockStatus} (${item.reservedQuantity} reserved)` }}</span>
          <template v-else>{{ form.getValues().stockStatus }}</template>
        </span>
      </TableCell>
      <TableCell className="!whitespace-normal max-w-xs break-words">
        <span class="text-sm font-medium text-slate-900">
          <EditableCell
            :isEditing="isEditing"
            name="remarks"
            type="text"
            :value="display.remarks"
            label=""
            multiline
          />
        </span>
      </TableCell>
      <TableCell>
        <span class="text-sm font-medium text-slate-900 flex flex-row gap-2">
          <Button
            v-if="isEditing"
            :onClick="save"
            colour="emerald"
            title="Save"
            :loading="updateIsPending"
          />
          <Button
            v-else
            :onClick="() => setIsEditing(true)"
            colour="emerald"
            title="Edit"
          />
          <Button
            v-if="isEditing"
            :onClick="cancel"
            colour="red"
            title="Cancel"
          />
          <Button
            v-else
            :onClick="() => setSplittingStock(item)"
            colour="indigo"
            title="Split"
            :disabled="item.availableQuantity === 0"
          />
        </span>
      </TableCell>
    </FormProvider>
  </TableRow>
</template>
