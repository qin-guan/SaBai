<script setup lang="ts">
import { computed, ref } from 'vue'
import { useMutation, useQuery, useQueryClient } from '@tanstack/vue-query'
import toast from '~/classic/lib/toast'
import { HiOutlineArrowUpTray } from '~/classic/icons'
import {
  saBaiAPIEndpointsDentalAttachmentsListGetEndpointQueryKey,
  saBaiAPIEndpointsDentalAttachmentsListGetEndpointQueryOptions,
  saBaiAPIEndpointsDentalAttachmentsRemoveDeleteEndpointMutationOptions,
} from '#classic/sdk-hooks'
import LoadingSpinner from '~/classic/components/LoadingSpinner.vue'
import Button from '~/classic/components/interactive/Button/Button.vue'
import UploadDocumentsModal from '~/classic/components/patient-documents/UploadDocumentsModal.vue'
import { apiConfig } from '~/classic/lib/api/config'
import { getApiErrorMessage } from '~/classic/lib/api/errors'
import AttachmentRow from './DentalAttachmentRow.vue'

/**
 * Files attached to a visit's dental consultation. A file is uploaded as a patient document
 * (`POST /files`) and then linked to the consultation, which must be saved first: until it is,
 * the card says so and uploading is off. Removing an attachment only unlinks it; the file stays
 * in the patient's documents.
 */
const props = defineProps<{
  patientId: string
  visitId: string
  /** Whether this visit's dental consultation exists on the server. */
  isSaved: boolean
}>()

const isUploadOpen = ref(false)
const queryClient = useQueryClient()

// The API answers 404 until the consultation exists, so don't ask before then.
const {
  data: attachments,
  isLoading,
  isError,
} = useQuery(
  computed(() => ({
    ...saBaiAPIEndpointsDentalAttachmentsListGetEndpointQueryOptions(
      { path: { visitId: props.visitId } },
      apiConfig,
    ),
    enabled: props.isSaved,
    refetchOnMount: 'always' as const,
  })),
)

const remove = useMutation({
  ...saBaiAPIEndpointsDentalAttachmentsRemoveDeleteEndpointMutationOptions(
    apiConfig,
  ),
  onSuccess: () => {
    toast.success('Attachment removed')
    return queryClient.invalidateQueries({
      queryKey: saBaiAPIEndpointsDentalAttachmentsListGetEndpointQueryKey({
        path: { visitId: props.visitId },
      }),
    })
  },
  onError: (error) =>
    toast.error(getApiErrorMessage(error, 'Failed to remove attachment')),
})
const { isPending: isRemovePending, variables: removeVariables } = remove
</script>

<template>
  <div class="flex flex-col gap-3">
    <p class="text-sm text-slate-500">
      Documents uploaded here are linked to this dental consultation and also
      appear in the patient's documents.
    </p>

    <p
      v-if="!isSaved"
      role="status"
      class="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800"
    >
      Save the dental consultation first. Attachments can be added once it
      has been saved.
    </p>

    <Button
      colour="emerald"
      title="Upload Attachment"
      :disabled="!isSaved"
      :onClick="() => (isUploadOpen = true)"
      className="self-start"
    >
      <template #icon><HiOutlineArrowUpTray class="h-5 w-5" /></template>
    </Button>

    <template v-if="isSaved">
      <LoadingSpinner v-if="isLoading" message="Loading attachments..." />
      <p v-else-if="isError" class="text-sm text-red-700">
        Could not load dental attachments.
      </p>
      <ul v-else-if="attachments?.length" class="divide-y divide-slate-100">
        <AttachmentRow
          v-for="attachment in attachments"
          :key="attachment.id"
          :attachment="attachment"
          :isRemoving="
            isRemovePending &&
            removeVariables?.path.fileId === attachment.fileId
          "
          :onRemove="
            () =>
              remove.mutate({
                path: { visitId, fileId: attachment.fileId },
              })
          "
        />
      </ul>
      <p v-else class="text-sm text-slate-500">
        No attachments for this consultation.
      </p>
    </template>

    <!-- Portalled out of the dental <form> so Enter in a description box doesn't submit it. -->
    <Teleport v-if="isUploadOpen" to="body">
      <UploadDocumentsModal
        :patientId="patientId"
        :visitId="visitId"
        title="Upload Dental Attachments"
        :onClose="() => (isUploadOpen = false)"
      />
    </Teleport>
  </div>
</template>
