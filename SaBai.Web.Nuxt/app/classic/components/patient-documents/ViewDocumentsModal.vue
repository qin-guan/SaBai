<script setup lang="ts">
import { computed } from 'vue'
import { useQuery } from '@tanstack/vue-query'
import { saBaiAPIEndpointsFilesListGetEndpointQueryOptions } from '#classic/sdk-hooks'
import type { SaBaiAPIEndpointsFilesListGetResponse } from '@sabai/sdk/types'
import Modal from '~/classic/components/interactive/Modal.vue'
import LoadingSpinner from '~/classic/components/LoadingSpinner.vue'
import { apiConfig } from '~/classic/lib/api/config'

type PatientDocument = SaBaiAPIEndpointsFilesListGetResponse

/** Lists a patient's documents, each linking to the file in a new tab. */
const props = defineProps<{
  patientId: string
  onClose: () => void
}>()

function formatUploadedAt(createdAt: PatientDocument['createdAt']) {
  return new Date(createdAt).toLocaleString('en-GB', {
    dateStyle: 'medium',
    timeStyle: 'short',
  })
}

// Refetched on every open so newly uploaded documents show up.
const {
  data: documents,
  isLoading,
  isError,
} = useQuery(
  computed(() => ({
    ...saBaiAPIEndpointsFilesListGetEndpointQueryOptions(
      { query: { patientId: props.patientId } },
      apiConfig,
    ),
    refetchOnMount: 'always' as const,
  })),
)
</script>

<template>
  <Modal
    title="View Documents"
    :on-close="onClose"
    maxWidthClassName="max-w-3xl"
  >
    <LoadingSpinner v-if="isLoading" message="Loading documents..." />

    <p v-else-if="isError" class="py-4 text-center text-red-700">Could not load documents.</p>

    <p v-else-if="!documents?.length" class="py-4 text-center text-slate-500">No documents found.</p>

    <ul v-else class="flex max-h-[60vh] flex-col divide-y divide-slate-100 overflow-y-auto">
      <li
        v-for="doc in documents"
        :key="doc.id"
        class="flex flex-col gap-1 py-3 sm:flex-row sm:items-start sm:justify-between sm:gap-4"
      >
        <div class="min-w-0">
          <!-- Same-origin, so the session cookie authorises the download. -->
          <a
            :href="`${apiConfig.baseURL}/files/${doc.id}/content`"
            target="_blank"
            rel="noopener noreferrer"
            title="Open document in new tab"
            class="break-all text-indigo-600 underline"
          >{{ doc.fileName }}</a>
          <p
            :class="[
              'text-sm',
              doc.description ? 'text-slate-600' : 'italic text-slate-400',
            ]"
          >{{ doc.description || 'No description' }}</p>
        </div>
        <p class="shrink-0 text-sm text-slate-500">{{ formatUploadedAt(doc.createdAt) }}</p>
      </li>
    </ul>
  </Modal>
</template>
