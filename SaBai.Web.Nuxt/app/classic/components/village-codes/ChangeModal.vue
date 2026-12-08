<script setup lang="ts">
import { computed, watch } from 'vue'
import { useMutation, useQueryClient } from '@tanstack/vue-query'
import toast from '~/classic/lib/toast'
import Modal from '~/classic/components/interactive/Modal.vue'
import type { SaBaiAPIEndpointsVillageCodesCreatePostRequest } from '@sabai/sdk/types'
import {
  saBaiAPIEndpointsVillageCodesCreatePostEndpointMutationOptions,
  saBaiAPIEndpointsVillageCodesListGetEndpointQueryKey,
  saBaiAPIEndpointsVillageCodesUpdatePatchEndpointMutationOptions,
} from '#classic/sdk-hooks'
import { apiConfig } from '~/classic/lib/api/config'
import { getApiErrorMessage } from '~/classic/lib/api/errors'
import { DEFAULT_FORM, type FormFields } from '~/classic/types/village-codes'
import { FormProvider, useForm, useWatch, type SubmitHandler } from '~/classic/lib/form'
import RHFInput from '~/classic/components/interactive/RHF/RHFInput.vue'
import { useSaveOnWrite } from '~/classic/hooks/useSaveOnWrite'
import Button from '~/classic/components/interactive/Button/Button.vue'
import ModalToast from '~/classic/components/interactive/ModalToast.vue'

const props = defineProps<{
  onClose: () => void
  activeForm: FormFields | null
}>()

const queryClient = useQueryClient()

const invalidateVillageCodes = () => {
  queryClient.invalidateQueries({
    queryKey: saBaiAPIEndpointsVillageCodesListGetEndpointQueryKey({
      query: { includeHidden: false },
    }),
  })
  queryClient.invalidateQueries({
    queryKey: saBaiAPIEndpointsVillageCodesListGetEndpointQueryKey({
      query: { includeHidden: true },
    }),
  })
}

const [formData, setFormData, clearFormData] =
  useSaveOnWrite<SaBaiAPIEndpointsVillageCodesCreatePostRequest>(
    'village-codes-form',
    DEFAULT_FORM,
    [], // No dependencies
  )

const isEditing = computed(() => !!(props.activeForm && props.activeForm.id))

// only use the saved data when creating a village code
const currentValues = computed<FormFields>(() =>
  isEditing.value
    ? props.activeForm!
    : {
        name: formData.value.name,
        code: formData.value.code,
        colorHex: formData.value.colorHex,
        isVisible: formData.value.isVisible,
      },
)

const form = useForm<FormFields>(() => ({
  values: currentValues.value,
}))
// React reads `isDirty` on every render, which subscribes the form to it.
void form.formState.isDirty

const watchedColor = useWatch({
  name: 'colorHex',
  defaultValue: DEFAULT_FORM.colorHex,
  control: form.control,
})

// Useful link for subscription mechanism: https://react-hook-form.com/docs/useform/subscribe
watch(
  isEditing,
  (editing, _previous, onCleanup) => {
    if (editing) return

    onCleanup(
      form.subscribe({
        formState: {
          values: true,
        },
        callback: ({ values }) => {
          setFormData({
            name: values?.name ?? DEFAULT_FORM.name,
            code: values?.code ?? DEFAULT_FORM.code,
            colorHex: values?.colorHex ?? DEFAULT_FORM.colorHex,
            isVisible: values?.isVisible ?? DEFAULT_FORM.isVisible,
          })
        },
      }),
    )
  },
  { immediate: true, flush: 'post' },
)

const createMutation = useMutation({
  ...saBaiAPIEndpointsVillageCodesCreatePostEndpointMutationOptions(apiConfig),
  onSuccess: () => {
    invalidateVillageCodes()
    form.reset()
    clearFormData()
    props.onClose()
    toast.success('Village code created!')
  },
  onError: (err) => {
    console.error(err)
    toast.error(getApiErrorMessage(err, 'Unable to create village code.'), {
      toasterId: 'modal',
    })
  },
})

const updateMutation = useMutation({
  ...saBaiAPIEndpointsVillageCodesUpdatePatchEndpointMutationOptions(apiConfig),
  onSuccess: () => {
    invalidateVillageCodes()
    form.reset()
    props.onClose()
    toast.success('Village code updated!')
  },
  onError: (err) => {
    console.error(err)
    toast.error(getApiErrorMessage(err, 'Unable to update village code.'), {
      toasterId: 'modal',
    })
  },
})

const handleSubmit: SubmitHandler<FormFields> = async (data) => {
  if (props.activeForm && props.activeForm.id) {
    handleEdit(data)
  } else {
    createMutation.mutate({
      body: {
        code: data.code,
        name: data.name,
        colorHex: data.colorHex,
        isVisible: data.isVisible ?? true,
      },
    })
  }
}

const handleEdit = async (data: FormFields) => {
  if (form.formState.isDirty) {
    updateMutation.mutate({
      path: { id: props.activeForm!.id! }, // Non-null assertion operator because handleEdit only gets called by handleSubmit which already does the check
      body: {
        code: data.code,
        name: data.name,
        colorHex: data.colorHex,
        isVisible: data.isVisible,
      },
    })
  } else {
    toast.error('Fields not changed!', { toasterId: 'modal' })
  }
}

const onFormSubmit = (e: Event) => {
  e.preventDefault()
  form.handleSubmit(handleSubmit)(e)
}
</script>

<template>
  <Modal :onClose="onClose">
    <h2 class="text-xl font-bold mb-4">
      {{ activeForm?.id ? 'Edit Village Code' : 'New Village Code' }}
    </h2>
    <ModalToast />
    <FormProvider v-bind="form">
      <form @submit="onFormSubmit">
        <RHFInput name="code" label="Code" type="text" placeholder="e.g. V001" required />
        <RHFInput name="name" label="Name" type="text" placeholder="Central Village" required />
        <div class="flex gap-2 mt-1 items-end mb-4">
          <RHFInput name="colorHex" label="Color" type="color" className="w-full" />
          <input
            id="color-value"
            readonly
            :value="watchedColor"
            class="h-10 block w-full rounded-md border border-slate-300 px-3 bg-slate-50 text-slate-500"
          />
        </div>
        <RHFInput
          name="isVisible"
          label="Is Visible?"
          type="checkbox"
          className="flex flex-row-reverse"
        />
        <div class="flex gap-3 mt-6 justify-center">
          <Button colour="red" :onClick="onClose" title="Cancel" className="w-full" />
          <Button colour="emerald" title="Save" className="w-full" type="submit" />
        </div>
      </form>
    </FormProvider>
  </Modal>
</template>
