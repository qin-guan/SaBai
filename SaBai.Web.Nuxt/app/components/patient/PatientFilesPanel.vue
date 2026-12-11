<script setup lang="ts">
import { PhCamera, PhFile, PhFileImage, PhFilePdf, PhUploadSimple, PhX } from '@phosphor-icons/vue'
import { toast } from 'vue-sonner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { fileContentUrl } from '@/composables/useDentalAttachments'
import { formatFileSize, photoFileName, UPLOAD_ACCEPT, UPLOAD_TYPES_HINT, uploadFileError } from '@/utils/attachments'

/**
 * The files uploaded for this patient (an image or PDF opens in the preview
 * dialog, a Word document is downloaded), with a picker
 * to upload more (PDF, JPEG, PNG or DOCX) and a camera to photograph a paper
 * document. Uploading needs a connection; the list is served from the cache offline.
 */
const props = defineProps<{ patientId: string }>()

const { isOnline } = useSyncState()
const { data, isLoading, isError, error } = usePatientFiles(() => props.patientId)
const upload = useUploadPatientFile(() => props.patientId)
const files = computed(() => data.value ?? [])

/** Each file as the preview dialog shows it (null for one that can only be downloaded), in list order. */
const previews = computed(() => files.value.map(file => toPreviewFile({
  url: fileContentUrl(file.id),
  name: file.fileName,
  // The stored name's extension is set by the API from the file's bytes.
  typeName: file.storedFileName || file.fileName,
  sizeBytes: file.sizeBytes,
})))

const description = ref('')
const fileInput = ref<HTMLInputElement>()
const uploading = ref(false)
const blockedReason = computed(() => (isOnline.value ? null : 'You need a connection to upload files.'))

async function onPick(event: Event) {
  const input = event.target as HTMLInputElement
  const picked = [...(input.files ?? [])]
  input.value = ''
  if (picked.length === 0 || uploading.value)
    return
  if (blockedReason.value) {
    toast.warning(blockedReason.value)
    return
  }
  // One request per file: the API refuses a whole batch for one bad file.
  uploading.value = true
  let added = 0
  try {
    for (const file of picked) {
      const problem = uploadFileError(file)
      if (problem) {
        toast.error(problem)
        continue
      }
      try {
        await upload.mutateAsync({ file, description: description.value })
        added++
      }
      catch (err) {
        toast.error(`${file.name}: ${describeLoadError(err, "Couldn't upload the file.")}`)
      }
    }
  }
  finally {
    uploading.value = false
  }
  if (added > 0) {
    description.value = ''
    toast.success(added === 1 ? 'File uploaded.' : `${added} files uploaded.`)
  }
}

const showCamera = ref(false)
/** The photo just taken, shown for a check before it is uploaded. */
const photo = ref<string | null>(null)

function openCamera() {
  if (blockedReason.value) {
    toast.warning(blockedReason.value)
    return
  }
  showCamera.value = true
}

function closeCamera() {
  showCamera.value = false
  photo.value = null
}

async function uploadPhoto() {
  if (!photo.value || uploading.value)
    return
  if (blockedReason.value) {
    toast.warning(blockedReason.value)
    return
  }
  uploading.value = true
  try {
    const file = await dataUrlToFile(photo.value, photoFileName())
    await upload.mutateAsync({ file, description: description.value })
    description.value = ''
    closeCamera()
    toast.success('Photo uploaded.')
  }
  catch (err) {
    toast.error(describeLoadError(err, "Couldn't upload the photo."))
  }
  finally {
    uploading.value = false
  }
}

const timeFormat = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' })
</script>

<template>
  <AppPanel
    title="Attached files"
    tone="reference"
    :description="isLoading || isError ? undefined : `${files.length} ${files.length === 1 ? 'file' : 'files'}`"
    collapsible
    collapse-key="patient-files"
    flush
  >
    <div class="flex flex-col gap-2 border-b border-border px-3 py-2">
      <FormField v-slot="{ id, describedby }" label="Description of the next file" :hint="UPLOAD_TYPES_HINT">
        <Input
          :id="id"
          v-model="description"
          placeholder="e.g. Hospital discharge letter"
          :aria-describedby="describedby"
          @keydown.enter.prevent.stop
        />
      </FormField>
      <div class="flex flex-wrap gap-2">
        <input
          ref="fileInput"
          type="file"
          multiple
          class="sr-only"
          tabindex="-1"
          :accept="UPLOAD_ACCEPT"
          aria-label="Choose files to upload"
          @change="onPick"
        >
        <Button variant="outline" :disabled="uploading || !!blockedReason" class="w-full sm:w-auto" @click="fileInput?.click()">
          <PhUploadSimple aria-hidden="true" /> {{ uploading ? 'Uploading…' : 'Upload files' }}
        </Button>
        <Button v-if="!showCamera" variant="outline" :disabled="uploading || !!blockedReason" class="w-full sm:w-auto" @click="openCamera">
          <PhCamera aria-hidden="true" /> Take photo
        </Button>
      </div>
      <div v-if="showCamera" class="flex flex-col items-center gap-2 border border-border p-2">
        <WebcamCapture v-model="photo" label="Photo of the document" :required="false" :head-guide="false" full-frame :size="480" />
        <div class="flex flex-wrap justify-center gap-2">
          <Button v-if="photo" variant="success" :disabled="uploading || !!blockedReason" @click="uploadPhoto">
            <PhUploadSimple aria-hidden="true" /> {{ uploading ? 'Uploading…' : 'Upload photo' }}
          </Button>
          <Button variant="outline" :disabled="uploading" @click="closeCamera">
            <PhX aria-hidden="true" /> Close camera
          </Button>
        </div>
      </div>
      <p v-if="blockedReason" class="text-xs text-muted-foreground touch:text-sm" role="status">
        {{ blockedReason }}
      </p>
    </div>

    <StateMessage v-if="isLoading" kind="loading" message="Loading files…" />
    <StateMessage v-else-if="isError" kind="error" :message="describeLoadError(error, 'Couldn\'t load files.')" />
    <StateMessage v-else-if="files.length === 0" message="No files attached to this patient." />
    <ul v-else class="divide-y divide-border">
      <li v-for="(file, i) in files" :key="file.id" class="flex items-start gap-2 px-3 py-2">
        <component
          :is="previews[i]?.kind === 'pdf' ? PhFilePdf : previews[i] ? PhFileImage : PhFile"
          class="mt-0.5 size-4 shrink-0 text-muted-foreground"
          aria-hidden="true"
        />
        <div class="min-w-0 flex-1">
          <a
            :href="fileContentUrl(file.id)"
            target="_blank"
            rel="noopener noreferrer"
            class="font-semibold break-all text-primary underline-offset-2 hover:underline"
            :aria-haspopup="previews[i] ? 'dialog' : undefined"
            @click="previewOnClick($event, previews[i], previews)"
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
