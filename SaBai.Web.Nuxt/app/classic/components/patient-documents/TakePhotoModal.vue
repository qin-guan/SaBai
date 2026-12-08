<script setup lang="ts">
import { ref } from 'vue'
import toast from '~/classic/lib/toast'
import Modal from '~/classic/components/interactive/Modal.vue'
import ModalToast from '~/classic/components/interactive/ModalToast.vue'
import Button from '~/classic/components/interactive/Button/Button.vue'
import WebcamInput from '~/classic/components/interactive/inputs/WebcamInput.vue'
import { dataUrlToFile, getFileError } from '~/classic/lib/utils/files'
import { useUploadPatientFiles } from './useUploadPatientFiles'
import { photoFileName, type UploadedPhoto } from './takePhotoModal'

/**
 * Takes a photo with the device camera and uploads it as a patient document. `onUploaded` gets
 * the new file's id and the captured image, for callers that link the photo to a record.
 */
const props = withDefaults(
  defineProps<{
    patientId: string
    onClose: () => void
    onUploaded?: (photo: UploadedPhoto) => void
    title?: string
    defaultDescription?: string
  }>(),
  { onUploaded: undefined, title: 'Take Photo', defaultDescription: '' },
)

const photo = ref<string | null>(null)
const setPhoto = (picture: string | null) => {
  photo.value = picture
}
const description = ref(props.defaultDescription)
const upload = useUploadPatientFiles(props.patientId)
const isUploading = upload.isPending

const handleUpload = () => {
  const taken = photo.value
  if (!taken) return
  const file = dataUrlToFile(taken, photoFileName())
  const error = getFileError(file.size, file.type)
  if (error) {
    toast.error(error, { toasterId: 'modal' })
    return
  }

  upload.mutate([{ file, description: description.value }], {
    onError: error => toast.error(error.message, { toasterId: 'modal' }),
    onSuccess: ([uploaded]) => {
      toast.success('Uploaded photo')
      props.onUploaded?.({ fileId: uploaded!.fileId, dataUrl: taken })
      props.onClose()
    },
  })
}

function onDescriptionInput(e: Event) {
  description.value = (e.target as HTMLInputElement).value
}
</script>

<template>
  <!-- Closing mid-upload would hide any failure message. -->
  <Modal
    :title="title"
    :on-close="() => !isUploading && onClose()"
    maxWidthClassName="max-w-lg"
  >
    <ModalToast />
    <div class="flex flex-col gap-4">
      <WebcamInput
        :imageDetails="photo"
        :setImageDetails="setPhoto"
        :size="480"
        :required="false"
      />

      <input
        v-if="photo"
        type="text"
        aria-label="Photo description"
        placeholder="Add description..."
        :value="description"
        :disabled="isUploading"
        class="w-full rounded border border-slate-300 px-2 py-1 text-sm"
        @input="onDescriptionInput"
      />

      <Button
        colour="emerald"
        :title="isUploading ? 'Uploading...' : 'Upload'"
        :loading="isUploading"
        :disabled="!photo"
        :on-click="handleUpload"
        className="w-full"
      />
    </div>
  </Modal>
</template>
