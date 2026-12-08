<script setup lang="ts">
import type { SaBaiAPIEndpointsDentalAttachmentsAttachmentResponse as Attachment } from '@sabai/sdk/types'
import { HiOutlineTrash } from '~/classic/icons'
import { apiConfig } from '~/classic/lib/api/config'
import { formatFileSize } from '~/classic/lib/utils/files'

defineProps<{
  attachment: Attachment
  onRemove: () => void
  isRemoving: boolean
}>()

function formatAttachedAt(attachedAt: string) {
  return new Date(attachedAt).toLocaleString('en-GB', {
    dateStyle: 'medium',
    timeStyle: 'short',
  })
}
</script>

<template>
  <li class="flex flex-col gap-2 py-3 sm:flex-row sm:items-start sm:justify-between sm:gap-4">
    <div class="min-w-0">
      <!-- Same-origin, so the session cookie authorises the download. -->
      <a
        :href="`${apiConfig.baseURL}/files/${attachment.fileId}/content`"
        target="_blank"
        rel="noopener noreferrer"
        title="Open attachment in new tab"
        class="break-all text-indigo-600 underline"
      >{{ attachment.fileName }}</a>
      <p v-if="attachment.description" class="text-sm text-slate-600">{{ attachment.description }}</p>
      <p class="text-sm text-slate-500">{{ formatFileSize(attachment.sizeBytes) }} · attached {{ formatAttachedAt(attachment.attachedAt) }}</p>
    </div>
    <button
      type="button"
      :disabled="isRemoving"
      :aria-label="`Remove ${attachment.fileName}`"
      title="Remove from this dental consultation (the file stays in the patient's documents)"
      class="inline-flex shrink-0 items-center gap-1 self-start rounded p-1 text-sm text-red-600 transition hover:bg-red-50 disabled:cursor-wait disabled:opacity-50"
      @click="onRemove"
    >
      <HiOutlineTrash class="h-4 w-4" />
      Remove
    </button>
  </li>
</template>
