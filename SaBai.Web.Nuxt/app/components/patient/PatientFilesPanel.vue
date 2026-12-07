<script setup lang="ts">
import { PhFile } from '@phosphor-icons/vue'
import { fileContentUrl } from '@/composables/useDentalAttachments'
import { formatFileSize } from '@/utils/attachments'

/** The files uploaded for this patient, each opening in a new tab. */
const props = defineProps<{ patientId: string }>()

const { data, isLoading, isError, error } = usePatientFiles(() => props.patientId)
const files = computed(() => data.value ?? [])

const timeFormat = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' })
</script>

<template>
  <AppPanel
    title="Attached files"
    :description="isLoading || isError ? undefined : `${files.length} ${files.length === 1 ? 'file' : 'files'}`"
    collapsible
    collapse-key="patient-files"
    flush
  >
    <StateMessage v-if="isLoading" kind="loading" message="Loading files..." />
    <StateMessage v-else-if="isError" kind="error" :message="describeLoadError(error, 'Unable to load files.')" />
    <StateMessage v-else-if="files.length === 0" message="No files attached to this patient." />
    <ul v-else class="divide-y divide-border">
      <li v-for="file in files" :key="file.id" class="flex items-start gap-2 px-3 py-2">
        <PhFile class="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
        <div class="min-w-0 flex-1">
          <a
            :href="fileContentUrl(file.id)"
            target="_blank"
            rel="noopener noreferrer"
            class="font-semibold break-all text-primary underline-offset-2 hover:underline"
          >
            {{ file.fileName }}
          </a>
          <p class="text-xs text-muted-foreground touch:text-sm">
            {{ file.description || 'No description' }}
          </p>
        </div>
        <p class="shrink-0 text-right text-xs text-muted-foreground touch:text-sm">
          {{ timeFormat.format(new Date(file.createdAt)) }}
          <span v-if="formatFileSize(file.sizeBytes)"><br>{{ formatFileSize(file.sizeBytes) }}</span>
        </p>
      </li>
    </ul>
  </AppPanel>
</template>
