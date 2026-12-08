<script setup lang="ts">
import { ref, type ObjectDirective } from 'vue'
import { FormProvider, useForm, zodResolver, type SubmitHandler } from '~/classic/lib/form'
import { useMutation, useQueryClient } from '@tanstack/vue-query'
import toast from '~/classic/lib/toast'
import TableRow from '~/classic/components/TableRow.vue'
import TableCell from '~/classic/components/TableCell.vue'
import EditableCell from '~/classic/components/interactive/EditableCell.vue'
import Button from '~/classic/components/interactive/Button/Button.vue'
import {
  saBaiAPIEndpointsReferralPartnersDeleteDeleteEndpointMutationOptions,
  saBaiAPIEndpointsReferralPartnersListGetEndpointQueryKey,
  saBaiAPIEndpointsReferralPartnersUpdatePutEndpointMutationOptions,
} from '#classic/sdk-hooks'
import { apiConfig } from '~/classic/lib/api/config'
import { getApiErrorMessage } from '~/classic/lib/api/errors'
import { editPartnerFormSchema, REMARKS_MAX_LENGTH } from '~/classic/lib/validation/referralPartners'
import DeleteConfirmModal from './DeleteConfirmModal.vue'
import type { EditFormFields } from './types'

// React: `PartnerRow(partner: ReferralPartner)`, called as `<PartnerRow {...partner} />`.
// The fields of a partner the row does not use are not props (and must not
// land on the `<tr>` as attributes).
defineOptions({ inheritAttrs: false })

const partner = defineProps<{
  id: string
  name: string
  remarks: string | null
  isActive: boolean
}>()

// A controlled checkbox as React renders it: the `checked` attribute reflects
// the value at mount only, afterwards only the property follows the state.
const vChecked: ObjectDirective<HTMLInputElement, boolean | undefined> = {
  created(el, { value }) {
    if (value === undefined) return
    el.defaultChecked = value
    el.checked = value
  },
  updated(el, { value }) {
    if (value !== undefined) el.checked = value
  },
}

const isEditing = ref<boolean>(false)
const isDeleting = ref<boolean>(false)

const form = useForm<EditFormFields>(() => ({
  resolver: zodResolver(editPartnerFormSchema),
  values: {
    id: partner.id,
    name: partner.name,
    remarks: partner.remarks ?? '',
    isActive: partner.isActive,
  },
}))

const queryClient = useQueryClient()
const invalidateList = () =>
  queryClient.invalidateQueries({
    queryKey: saBaiAPIEndpointsReferralPartnersListGetEndpointQueryKey(),
  })

const updateMutation = useMutation({
  ...saBaiAPIEndpointsReferralPartnersUpdatePutEndpointMutationOptions(apiConfig),
  onSuccess: () => {
    toast.success('Successfully updated!')
    invalidateList()
    isEditing.value = false
  },
  onError: (err) => {
    toast.error(getApiErrorMessage(err, 'An error has occurred.'))
    console.error(err)
  },
})

function cancelEdit() {
  form.reset()
  isEditing.value = false
}

const deleteMutation = useMutation({
  ...saBaiAPIEndpointsReferralPartnersDeleteDeleteEndpointMutationOptions(apiConfig),
  onSuccess: () => {
    toast.success('Successfully deleted.')
    invalidateList()
    isDeleting.value = false
  },
  onError: (err) => {
    console.error(err)
    toast.error(getApiErrorMessage(err, 'Unable to delete referral partner.'))
    isDeleting.value = false
  },
})
const { isPending: isDeletePending } = deleteMutation

const { isPending: isSaving } = updateMutation

const handleSubmit: SubmitHandler<EditFormFields> = async (data) => {
  const hasChanged =
    data.name !== partner.name ||
    data.remarks !== (partner.remarks ?? '') ||
    data.isActive !== partner.isActive

  if (!hasChanged) {
    toast.error('No form field changed!')
    return
  }

  updateMutation.mutate({
    path: { id: partner.id },
    body: {
      name: data.name,
      // blank remarks are stored as null, so an update can clear them
      remarks: data.remarks || null,
      isActive: data.isActive,
    },
  })
}
</script>

<template>
  <TableRow>
    <FormProvider v-bind="form">
      <TableCell>
        <span class="text-sm font-medium text-slate-900">
          <EditableCell :isEditing="isEditing" name="name" type="text" :value="partner.name" />
        </span>
      </TableCell>
      <TableCell className="whitespace-normal! wrap-anywhere min-w-48">
        <span class="text-sm font-medium text-slate-900">
          <EditableCell
            :isEditing="isEditing"
            name="remarks"
            type="text"
            :value="partner.remarks ?? ''"
            :maxLength="REMARKS_MAX_LENGTH"
            multiline
          />
        </span>
      </TableCell>
      <TableCell>
        <!-- One element for both states, as in React: the read-only checkbox
             becomes the registered one (and keeps the `checked` attribute it
             was mounted with). -->
        <input
          type="checkbox"
          :aria-label="`${partner.name} is active`"
          v-checked="isEditing ? undefined : partner.isActive"
          v-bind="
            isEditing
              ? form.register('isActive')
              : { 'aria-readonly': 'true', disabled: true, readonly: true }
          "
          :class="
            isEditing ? 'h-4 w-4 accent-blue-500 cursor-pointer' : 'h-4 w-4 accent-blue-500'
          "
        />
      </TableCell>
      <TableCell>
        <div class="flex gap-2">
          <template v-if="isEditing">
            <Button
              colour="emerald"
              :disabled="isSaving"
              :onClick="() => form.handleSubmit(handleSubmit)()"
              :title="isSaving ? 'Saving...' : 'Save'"
            />
            <Button colour="red" :onClick="cancelEdit" title="Cancel" />
          </template>
          <template v-else>
            <Button colour="emerald" :onClick="() => (isEditing = true)" title="Edit" />
            <Button colour="red" :onClick="() => (isDeleting = true)" title="Delete" />
          </template>

          <DeleteConfirmModal
            v-if="isDeleting"
            :partner="partner"
            :isDeleting="isDeletePending"
            :onCancel="() => (isDeleting = false)"
            :onConfirm="() => deleteMutation.mutate({ path: { id: partner.id } })"
          />
        </div>
      </TableCell>
    </FormProvider>
  </TableRow>
</template>
