<script setup lang="ts">
import { PhFile, PhFileImage, PhFilePdf, PhTrash, PhUploadSimple } from '@phosphor-icons/vue'
import { toast } from 'vue-sonner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import type { DentalAttachment } from '@/composables/useDentalAttachments'
import { fileContentUrl } from '@/composables/useDentalAttachments'
import { formatFileSize, readPickedFile, UPLOAD_ACCEPT, UPLOAD_TYPES_HINT, uploadFileError } from '@/utils/attachments'

/**
 * Files (X-rays, photos, reports) attached to the visit's dental consultation.
 * Each file is uploaded for the patient (`POST /files`) and then linked to the
 * consultation, so the consultation must be saved first. Uploading and removing
 * need a connection; the list is served from the cache offline. An image or
 * PDF opens in the preview dialog; a Word document is downloaded.
 */
const props = defineProps<{
  visitId: string
  patientId?: string
  /** Whether the dental consultation has been saved (the API refuses attachments until then). */
  saved: boolean
}>()

const { isOnline } = useSyncState()
const { data, isLoading, isError, error } = useDentalAttachments(() => props.visitId)
const attach = useAttachDentalFile(() => props.visitId, () => props.patientId)
const remove = useRemoveDentalAttachment(() => props.visitId)

const attachments = computed(() => data.value ?? [])

/** Each attachment as the preview dialog shows it (null for one that can only be downloaded), in list order. */
const previews = computed(() => attachments.value.map(attachment => toPreviewFile({
  url: fileContentUrl(attachment.fileId),
  name: attachment.fileName,
  contentType: attachment.contentType,
  sizeBytes: attachment.sizeBytes,
})))
const description = ref('')
const fileInput = ref<HTMLInputElement>()
const removing = ref<DentalAttachment | null>(null)
const uploading = ref(false)

const blockedReason = computed(() => {
  if (!props.saved)
    return 'Save the dental consult first, then attach files.'
  if (!isOnline.value)
    return 'You need a connection to upload files.'
  return null
})

async function onPick(event: Event) {
  const input = event.target as HTMLInputElement
  const picked = [...(input.files ?? [])]
  if (picked.length === 0 || uploading.value || blockedReason.value) {
    input.value = ''
    if (picked.length > 0 && !uploading.value && blockedReason.value)
      toast.warning(blockedReason.value)
    return
  }
  // One request per file: the API refuses a whole batch for one bad file.
  uploading.value = true
  let added = 0
  try {
    // Safari may drop the picked files once the input is cleared, so copy them first.
    const files = await Promise.all(picked.map(file =>
      uploadFileError(file) ? file : readPickedFile(file).catch(() => null),
    ))
    input.value = ''
    for (const [index, file] of files.entries()) {
      if (!file) {
        toast.error(`${picked[index]!.name} - Couldn't read the file. Choose it again.`)
        continue
      }
      const problem = uploadFileError(file)
      if (problem) {
        toast.error(problem)
        continue
      }
      try {
        await attach.mutateAsync({ file, description: description.value })
        added++
      }
      catch (err) {
        toast.error(`${file.name}: ${describeLoadError(err, "Couldn't attach the file.")}`)
      }
    }
  }
  finally {
    uploading.value = false
  }
  if (added > 0) {
    description.value = ''
    toast.success(added === 1 ? 'File attached.' : `${added} files attached.`)
  }
}

async function confirmRemove() {
  const target = removing.value
  if (!target || remove.isPending.value)
    return
  try {
    await remove.mutateAsync(target.fileId)
    toast.success('Attachment removed.')
    removing.value = null
  }
  catch (err) {
    toast.error(describeLoadError(err, "Couldn't remove the attachment."))
  }
}
</script>

<template>
  <div class="flex flex-col gap-3">
    <div class="grid grid-cols-1 gap-x-4 gap-y-3 sm:grid-cols-[1fr_auto] sm:items-end">
      <FormField v-slot="{ id, describedby }" label="Description of the next file" :hint="UPLOAD_TYPES_HINT">
        <Input
          :id="id"
          v-model="description"
          placeholder="e.g. Panoramic X-ray"
          :aria-describedby="describedby"
          @keydown.enter.prevent.stop
        />
      </FormField>
      <div>
        <input
          ref="fileInput"
          type="file"
          multiple
          class="sr-only"
          tabindex="-1"
          :accept="UPLOAD_ACCEPT"
          aria-label="Choose files to attach"
          @change="onPick"
        >
        <Button variant="outline" :disabled="uploading || !!blockedReason" class="w-full sm:w-auto" @click="fileInput?.click()">
          <PhUploadSimple aria-hidden="true" /> {{ uploading ? 'Uploading…' : 'Upload files' }}
        </Button>
      </div>
    </div>
    <p v-if="blockedReason" class="text-xs text-muted-foreground touch:text-sm" role="status">
      {{ blockedReason }}
    </p>

    <StateMessage v-if="isLoading" kind="loading" message="Loading attachments…" />
    <StateMessage v-else-if="isError && !data" kind="error" :message="describeLoadError(error, 'Couldn\'t load attachments.')" />
    <StateMessage v-else-if="attachments.length === 0" message="No files attached." class="px-0! py-0!" />
    <ul v-else class="flex flex-col divide-y divide-border border border-border" aria-label="Attached files">
      <li v-for="(attachment, i) in attachments" :key="attachment.id" class="flex flex-wrap items-center justify-between gap-2 bg-stripe px-3 py-2">
        <div class="flex min-w-0 items-start gap-2">
          <component
            :is="previews[i]?.kind === 'pdf' ? PhFilePdf : previews[i] ? PhFileImage : PhFile"
            class="mt-0.5 size-4 shrink-0 text-muted-foreground"
            aria-hidden="true"
          />
          <div class="min-w-0">
            <a
              :href="fileContentUrl(attachment.fileId)"
              target="_blank"
              rel="noopener noreferrer"
              class="block break-all text-sm font-semibold text-primary underline-offset-2 hover:underline"
              :aria-haspopup="previews[i] ? 'dialog' : undefined"
              @click="previewOnClick($event, previews[i], previews)"
            >
              {{ attachment.fileName }}
            </a>
            <p v-if="attachment.description" class="break-words text-xs text-foreground">
              {{ attachment.description }}
            </p>
            <p class="text-xs text-muted-foreground tabular-nums">
              {{ formatFileSize(attachment.sizeBytes) }} · {{ formatVisitDate(attachment.attachedAt) }}
            </p>
          </div>
        </div>
        <Button
          variant="ghost"
          size="sm"
          class="text-destructive"
          :disabled="!isOnline"
          :title="isOnline ? undefined : 'You need a connection to remove files'"
          :aria-label="`Remove ${attachment.fileName}`"
          @click="removing = attachment"
        >
          <PhTrash aria-hidden="true" /> Remove
        </Button>
      </li>
    </ul>

    <AppDialog v-if="removing" title="Remove attachment" size="sm" @close="removing = null">
      <p class="text-sm text-foreground">
        Remove <strong class="break-all">{{ removing.fileName }}</strong> from this dental consult?
      </p>
      <p class="mt-2 text-xs text-muted-foreground">
        The file stays in the patient's files. It's only removed from this consult.
      </p>
      <template #footer>
        <Button variant="outline" @click="removing = null">
          Cancel
        </Button>
        <Button variant="destructive" :disabled="remove.isPending.value" @click="confirmRemove">
          <PhTrash aria-hidden="true" /> {{ remove.isPending.value ? 'Removing…' : 'Remove' }}
        </Button>
      </template>
    </AppDialog>
  </div>
</template>
