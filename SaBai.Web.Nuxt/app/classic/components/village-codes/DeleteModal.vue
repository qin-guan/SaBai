<script setup lang="ts">
import { createTextVNode, type FunctionalComponent } from 'vue'
import { useMutation, useQueryClient } from '@tanstack/vue-query'
import toast from '~/classic/lib/toast'
import Modal from '~/classic/components/interactive/Modal.vue'
import {
  saBaiAPIEndpointsVillageCodesDeleteDeleteEndpointMutationOptions,
  saBaiAPIEndpointsVillageCodesListGetEndpointQueryKey,
} from '#classic/sdk-hooks'
import { apiConfig } from '~/classic/lib/api/config'
import { getApiErrorMessage } from '~/classic/lib/api/errors'
import type { FormFields } from '~/classic/types/village-codes'
import Button from '~/classic/components/interactive/Button/Button.vue'
import ModalToast from '~/classic/components/interactive/ModalToast.vue'

// Renders each part as its own text node, as React does for `text {value}`.
const Texts: FunctionalComponent<{ parts: (string | number | null | undefined)[] }> = (props) =>
  props.parts.filter((part) => part != null && part !== '').map((part) => createTextVNode(String(part)))
Texts.props = ['parts']

const props = defineProps<{
  onClose: () => void
  activeForm: FormFields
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

const deleteMutation = useMutation({
  ...saBaiAPIEndpointsVillageCodesDeleteDeleteEndpointMutationOptions(apiConfig),
  onSuccess: () => {
    invalidateVillageCodes()
    toast.success('Village code deleted!')
    props.onClose()
  },
  onError: (err) => {
    console.error(err)
    toast.error(
      getApiErrorMessage(
        err,
        'Unable to delete village code. Check that there are no visits with this village code before deleting.',
      ),
      { toasterId: 'modal' },
    )
  },
})
const { isPending } = deleteMutation
</script>

<template>
  <Modal :onClose="onClose">
    <h2 class="text-xl font-bold tracking-tight text-slate-900">Confirm Deletion</h2>
    <ModalToast />
    <p><Texts :parts="['Code: ', activeForm?.code]" /></p>
    <p><Texts :parts="['Name: ', activeForm?.name]" /></p>

    <div class="flex gap-2 justify-center">
      <Button :onClick="onClose" colour="red" title="Cancel" className="w-full" />
      <Button
        :onClick="() => deleteMutation.mutate({ path: { id: activeForm!.id! } })"
        :disabled="isPending"
        colour="emerald"
        :title="isPending ? 'Deleting...' : 'Confirm'"
        className="w-full"
      />
    </div>
  </Modal>
</template>
