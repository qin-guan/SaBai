<script lang="ts">
import type { SaBaiAPIEndpointsMedicationBrandsListGetResponse } from '@sabai/sdk/types'

export type BrandRowProps = SaBaiAPIEndpointsMedicationBrandsListGetResponse & {
  activeIngredientName: string
  unitOfMeasurement: string
}
</script>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { useMutation, useQuery, useQueryClient } from '@tanstack/vue-query'
import {
  FormProvider,
  useForm,
  useWatch,
  zodResolver,
  type SubmitHandler,
} from '~/classic/lib/form'
import toast from '~/classic/lib/toast'
import TableRow from '~/classic/components/TableRow.vue'
import TableCell from '~/classic/components/TableCell.vue'
import EditableCell from '~/classic/components/interactive/EditableCell.vue'
import DeleteConfirmModal from '~/classic/components/medication-brands/DeleteConfirmModal.vue'
import Button from '~/classic/components/interactive/Button/Button.vue'
import {
  saBaiAPIEndpointsMedicationBrandsDeleteDeleteEndpointMutationOptions,
  saBaiAPIEndpointsMedicationBrandsListGetEndpointQueryKey,
  saBaiAPIEndpointsMedicationBrandsUpdatePatchEndpoint1MutationOptions,
  saBaiAPIEndpointsMedicationIngredientsListGetEndpointQueryOptions,
} from '#classic/sdk-hooks'
import { apiConfig } from '~/classic/lib/api/config'
import { getApiErrorMessage } from '~/classic/lib/api/errors'
import { editBrandFormSchema } from '~/classic/lib/validation/medicationBrands'
import type { EditFormFields } from './types'
import IngredientDropdown from './IngredientDropdown.vue'

// The fields of `BrandRowProps`, written out (React spreads the brand into the row's props).
const brand = defineProps<{
  id: string
  name: string
  activeIngredientId: string
  remarks: string | null
  activeIngredientName: string
  unitOfMeasurement: string
}>()

const isEditing = ref(false)
const isDeleting = ref<boolean>(false)

const form = useForm<EditFormFields>(() => ({
  resolver: zodResolver(editBrandFormSchema),
  values: {
    id: brand.id,
    name: brand.name,
    activeIngredientId: brand.activeIngredientId,
    remarks: brand.remarks ?? '',
  },
}))

const {
  data: ingredients,
  isLoading,
  isError,
} = useQuery({
  ...saBaiAPIEndpointsMedicationIngredientsListGetEndpointQueryOptions(apiConfig),
  enabled: isEditing,
})

const selectedIngredientId = useWatch({
  control: form.control,
  name: 'activeIngredientId',
})
const selectedIngredient = computed(() =>
  ingredients.value?.find((ingredient) => ingredient.id === selectedIngredientId.value),
)

const queryClient = useQueryClient()

const updateMutation = useMutation({
  ...saBaiAPIEndpointsMedicationBrandsUpdatePatchEndpoint1MutationOptions(apiConfig),
  onSuccess: () => {
    toast.success('Successfully updated!')
    queryClient.invalidateQueries({
      queryKey: saBaiAPIEndpointsMedicationBrandsListGetEndpointQueryKey(),
    })
  },
  onError: (err) => {
    toast.error(getApiErrorMessage(err, 'An error has occurred.'))
    console.error(err)
    form.reset()
  },
})

const deleteMutation = useMutation({
  ...saBaiAPIEndpointsMedicationBrandsDeleteDeleteEndpointMutationOptions(apiConfig),
  onSuccess: () => {
    toast.success('Successfully deleted.')
    queryClient.invalidateQueries({
      queryKey: saBaiAPIEndpointsMedicationBrandsListGetEndpointQueryKey(),
    })
  },
  onError: (err) => {
    toast.error(
      getApiErrorMessage(
        err,
        'Error! Check that there are no stock records that depend on this brand.',
      ),
    )
    isDeleting.value = false
  },
})

const handleSubmit: SubmitHandler<EditFormFields> = async (data) => {
  const hasChanged =
    data.name !== brand.name ||
    data.activeIngredientId !== brand.activeIngredientId ||
    (data.remarks ?? '') !== (brand.remarks ?? '')

  if (!hasChanged) {
    toast.error('No form field changed!')
    return
  }

  updateMutation.mutate({
    path: { id: brand.id },
    body: {
      name: data.name,
      activeIngredientId: data.activeIngredientId,
      // the API requires remarks, so a blank value is sent as an empty string
      remarks: data.remarks ?? '',
    },
  })

  isEditing.value = !isEditing.value
}
</script>

<template>
  <TableRow>
    <FormProvider v-bind="form">
      <TableCell>
        <span class="text-sm font-medium text-slate-900">{{ brand.id }}</span>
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
        <div v-if="isEditing" class="text-sm font-medium text-slate-900">
          <IngredientDropdown :ingredients="ingredients" :isLoading="isLoading" :isError="isError" />
        </div>
        <span v-else class="text-sm font-medium text-slate-900">
          {{ brand.activeIngredientName }}
        </span>
      </TableCell>

      <TableCell>
        <span class="text-sm font-medium text-slate-900">
          {{
            isEditing
              ? (selectedIngredient?.unitOfMeasurement ?? brand.unitOfMeasurement)
              : brand.unitOfMeasurement
          }}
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
            :onConfirm="() => deleteMutation.mutate({ path: { id: brand.id } })"
            :brand="brand"
          />
        </div>
      </TableCell>
    </FormProvider>
  </TableRow>
</template>
