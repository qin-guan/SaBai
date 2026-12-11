<script setup lang="ts">
import { PhCamera, PhUploadSimple } from '@phosphor-icons/vue'
import { toast } from 'vue-sonner'
import { Button } from '@/components/ui/button'
import { fileContentUrl, useUploadPatientImage } from '@/composables/useDentalAttachments'
import { IMAGE_ACCEPT, IMAGE_TYPES_HINT, imageFileError, readPickedFile } from '@/utils/attachments'

/**
 * The dental consultation's mouth photo: take one with the camera or upload a
 * JPEG/PNG. Either way the image is uploaded for the patient straight away
 * (`POST /files`, so it also shows in the patient's files) and its id goes into
 * the form (`v-model`), which links it when the consultation is saved.
 * Uploading needs a connection; the saved photo is shown from the cache offline
 * only if the browser already has the image. The photo opens full size in the
 * preview dialog.
 */
const imageFileId = defineModel<string | undefined>({ default: '' })
const props = defineProps<{
  patientId?: string
  /** The photo id saved on the consultation, to tell when the shown photo is not saved yet. */
  savedFileId?: string | null
}>()

const { isOnline } = useSyncState()
const upload = useUploadPatientImage(() => props.patientId)
const uploading = upload.isPending

const showCamera = ref(false)
const captured = ref<string | null>(null)
const fileInput = ref<HTMLInputElement>()
/** The just-chosen image, shown from memory until the record is saved. */
const pendingUrl = ref<string | null>(null)
const failedToShow = ref(false)

const unsaved = computed(() => !!imageFileId.value && imageFileId.value !== (props.savedFileId ?? ''))
const src = computed(() => pendingUrl.value ?? (imageFileId.value ? fileContentUrl(imageFileId.value) : null))
const blockedReason = computed(() => isOnline.value ? null : 'You need a connection to add a photo.')

function setPending(file: File) {
  if (pendingUrl.value)
    URL.revokeObjectURL(pendingUrl.value)
  pendingUrl.value = URL.createObjectURL(file)
}
onBeforeUnmount(() => {
  if (pendingUrl.value)
    URL.revokeObjectURL(pendingUrl.value)
})
watch(imageFileId, () => { failedToShow.value = false })

async function send(file: File) {
  try {
    const uploaded = await upload.mutateAsync({ file, description: 'Mouth photo' })
    imageFileId.value = uploaded.id
    setPending(file)
    return true
  }
  catch (error) {
    toast.error(getApiErrorMessage(error, "Couldn't upload the photo."))
    return false
  }
}

async function onPick(event: Event) {
  const input = event.target as HTMLInputElement
  const picked = input.files?.[0]
  if (!picked || uploading.value) {
    input.value = ''
    return
  }
  const problem = blockedReason.value ? null : imageFileError(picked)
  // Safari may drop the picked file once the input is cleared, so copy it first.
  const file = blockedReason.value || problem ? null : await readPickedFile(picked).catch(() => null)
  input.value = ''
  if (blockedReason.value) {
    toast.warning(blockedReason.value)
    return
  }
  if (problem) {
    toast.error(problem)
    return
  }
  if (!file) {
    toast.error(`${picked.name} - Couldn't read the file. Choose it again.`)
    return
  }
  if (await send(file))
    toast.success('Photo added. Save the consult to attach it.')
}

watch(captured, async (dataUrl) => {
  if (!dataUrl)
    return
  const done = async () => {
    captured.value = null
    showCamera.value = false
  }
  if (blockedReason.value) {
    toast.warning(blockedReason.value)
    await done()
    return
  }
  const ok = await send(await dataUrlToFile(dataUrl, 'mouth-photo'))
  if (ok)
    toast.success('Photo added. Save the consult to attach it.')
  await done()
})

function openCamera() {
  if (blockedReason.value) {
    toast.warning(blockedReason.value)
    return
  }
  showCamera.value = true
}
</script>

<template>
  <!-- Left-aligned like the rest of the form; the buttons are outline, so the green Save stays the one strong action. -->
  <div class="flex flex-col items-start gap-3">
    <button
      v-if="src && !failedToShow"
      type="button"
      class="flex w-full max-w-sm cursor-zoom-in items-center justify-center border border-border bg-muted"
      aria-label="Enlarge the mouth photo"
      aria-haspopup="dialog"
      @click="src && openFilePreview({ url: src, name: 'Mouth photo', kind: 'image' })"
    >
      <img :src="src" alt="Mouth photo" class="max-h-72 w-full object-contain" data-mouth-photo @error="failedToShow = true">
    </button>
    <p v-else-if="src" class="text-sm text-muted-foreground touch:text-sm" role="status">
      A photo is attached but can't be shown right now.
    </p>
    <p v-else class="text-sm text-muted-foreground" data-mouth-photo-empty>
      No photo yet.
    </p>
    <p v-if="unsaved" class="text-xs font-semibold text-warning touch:text-sm" role="status">
      Save the dental consult to attach this photo.
    </p>

    <WebcamCapture
      v-if="showCamera"
      v-model="captured"
      label="Mouth photo"
      :required="false"
      :head-guide="false"
      :size="320"
    />

    <div class="flex flex-col gap-1.5">
      <div class="flex flex-wrap gap-2">
        <Button v-if="!showCamera" type="button" variant="outline" :disabled="uploading" @click="openCamera">
          <PhCamera aria-hidden="true" /> {{ imageFileId ? 'Retake photo' : 'Take photo' }}
        </Button>
        <Button v-else type="button" variant="outline" :disabled="uploading" @click="showCamera = false; captured = null">
          Cancel camera
        </Button>
        <input
          ref="fileInput"
          type="file"
          class="sr-only"
          tabindex="-1"
          :accept="IMAGE_ACCEPT"
          aria-label="Choose an image for the mouth photo"
          @change="onPick"
        >
        <Button type="button" variant="outline" :disabled="uploading" @click="blockedReason ? toast.warning(blockedReason) : fileInput?.click()">
          <PhUploadSimple aria-hidden="true" /> {{ uploading ? 'Uploading…' : 'Upload image' }}
        </Button>
      </div>
      <p class="text-xs text-muted-foreground touch:text-sm">
        Take one with the camera or upload an image ({{ IMAGE_TYPES_HINT }}). It's also saved to the patient's files.
      </p>
      <p v-if="blockedReason" class="text-xs text-muted-foreground touch:text-sm" role="status">
        {{ blockedReason }}
      </p>
    </div>
  </div>
</template>
