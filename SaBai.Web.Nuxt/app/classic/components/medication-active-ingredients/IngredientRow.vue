<script setup lang="ts">
import { ref } from 'vue'
import { useMutation, useQueryClient } from '@tanstack/vue-query'
import { FormProvider, useForm, type SubmitHandler } from '~/classic/lib/form'
import toast from '~/classic/lib/toast'
import TableRow from '~/classic/components/TableRow.vue'
import TableCell from '~/classic/components/TableCell.vue'
import EditableCell from '~/classic/components/interactive/EditableCell.vue'
import Button from '~/classic/components/interactive/Button/Button.vue'
import {
  saBaiAPIEndpointsMedicationIngredientsDeleteDeleteEndpointMutationOptions,
  saBaiAPIEndpointsMedicationIngredientsListGetEndpointQueryKey,
  saBaiAPIEndpointsMedicationIngredientsUpdatePutEndpointMutationOptions,
} from '#classic/sdk-hooks'
import { apiConfig } from '~/classic/lib/api/config'
import { getApiErrorMessage } from '~/classic/lib/api/errors'
import { positiveNumberOptions } from '~/classic/lib/utils/medication'
import DeleteConfirmModal from './DeleteConfirmModal.vue'
import type { EditFormFields } from './types'

// The fields of `SaBaiAPIEndpointsMedicationIngredientsListGetResponse`
// (React spreads the ingredient into the row's props).
const ingredient = defineProps<{
  id: string
  name: string
  unitOfMeasurement: string
  fallBelow: number
  remarks: string | null
}>()

const isEditing = ref<boolean>(false)
const isDeleting = ref<boolean>(false)

const form = useForm<EditFormFields>(() => ({
  values: {
    id: ingredient.id,
    name: ingredient.name,
    unitOfMeasurement: ingredient.unitOfMeasurement,
    fallBelow: ingredient.fallBelow,
    remarks: ingredient.remarks ?? '',
  },
}))

const queryClient = useQueryClient()
const updateMutation = useMutation({
  ...saBaiAPIEndpointsMedicationIngredientsUpdatePutEndpointMutationOptions(apiConfig),
  onSuccess: () => {
    toast.success('Successfully updated!')
    queryClient.invalidateQueries({
      queryKey: saBaiAPIEndpointsMedicationIngredientsListGetEndpointQueryKey(),
    })
  },
  onError: (err) => {
    toast.error(getApiErrorMessage(err, 'An error has occurred.'))
    console.error(err)
    form.reset()
  },
})

const deleteMutation = useMutation({
  ...saBaiAPIEndpointsMedicationIngredientsDeleteDeleteEndpointMutationOptions(apiConfig),
  onSuccess: () => {
    toast.success('Successfully deleted.')
    queryClient.invalidateQueries({
      queryKey: saBaiAPIEndpointsMedicationIngredientsListGetEndpointQueryKey(),
    })
  },
  onError: (err) => {
    toast.error(
      getApiErrorMessage(
        err,
        'Error! Check that there are no brands that depend on this active ingredient.',
      ),
    )
    isDeleting.value = false
  },
})

const handleSubmit: SubmitHandler<EditFormFields> = async (data) => {
  const hasChanged =
    data.name !== ingredient.name ||
    data.unitOfMeasurement !== ingredient.unitOfMeasurement ||
    data.fallBelow !== ingredient.fallBelow ||
    data.remarks !== ingredient.remarks

  if (!hasChanged) {
    toast.error('No form field changed!')
    return
  }

  updateMutation.mutate({
    path: { id: ingredient.id },
    body: {
      name: data.name,
      unitOfMeasurement: data.unitOfMeasurement,
      fallBelow: data.fallBelow,
      remarks: data.remarks,
    },
  })

  isEditing.value = !isEditing.value
}
</script>

<template>
  <TableRow>
    <FormProvider v-bind="form">
      <TableCell>
        <span class="text-sm font-medium text-slate-900">
          {{ ingredient.id }}
        </span>
      </TableCell>
      <TableCell>
        <span class="text-sm font-medium text-slate-900">
          <EditableCell
            :isEditing="isEditing"
            name="name"
            type="text"
            :value="form.getValues().name"
            label=""
          />
        </span>
      </TableCell>
      <TableCell>
        <span class="text-sm font-medium text-slate-900">
          <EditableCell
            :isEditing="isEditing"
            name="unitOfMeasurement"
            type="text"
            :value="form.getValues().unitOfMeasurement"
            label=""
          />
        </span>
      </TableCell>
      <TableCell>
        <span class="text-sm font-medium text-slate-900">
          <EditableCell
            :isEditing="isEditing"
            name="fallBelow"
            type="number"
            :value="form.getValues().fallBelow"
            label=""
            :registerOptions="positiveNumberOptions"
          />
        </span>
      </TableCell>
      <TableCell className="!whitespace-normal max-w-xs break-words">
        <span class="text-sm font-medium text-slate-900">
          <EditableCell
            :isEditing="isEditing"
            name="remarks"
            type="text"
            :value="form.getValues().remarks"
            label=""
            multiline
          />
        </span>
      </TableCell>
      <TableCell>
        <div class="flex items-left gap-2">
          <!--
            One element per button, as in React: the Edit button becomes the Save
            button (and Delete becomes Cancel) without being replaced, so it keeps the focus.
          -->
          <Button
            colour="emerald"
            :disabled="isEditing ? form.formState.isSubmitting : false"
            :onClick="isEditing ? () => form.handleSubmit(handleSubmit)() : () => (isEditing = !isEditing)"
            :title="isEditing ? (form.formState.isSubmitting ? 'Saving...' : 'Save') : 'Edit'"
          />

          <Button
            :onClick="
              isEditing
                ? () => {
                    form.reset()
                    isEditing = false
                  }
                : () => {
                    isDeleting = true
                  }
            "
            colour="red"
            :title="isEditing ? 'Cancel' : 'Delete'"
          />

          <DeleteConfirmModal
            v-if="isDeleting"
            :onCancel="() => (isDeleting = false)"
            :onConfirm="() => deleteMutation.mutate({ path: { id: ingredient.id } })"
            :ingredient="ingredient"
          />
        </div>
      </TableCell>
    </FormProvider>
  </TableRow>
</template>
