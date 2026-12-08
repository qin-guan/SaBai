<script setup lang="ts">
import { ref, shallowRef } from 'vue'
import toast from '~/classic/lib/toast'
import Modal from '~/classic/components/interactive/Modal.vue'
import ModalToast from '~/classic/components/interactive/ModalToast.vue'
import Button from '~/classic/components/interactive/Button/Button.vue'
import { ALLOWED_IMAGE_TYPES } from '~/classic/lib/constants/files'
import { fileToDataUrl, getImageFileError } from '~/classic/lib/utils/files'
import FileDropzone from './FileDropzone.vue'
import { useUploadPatientFiles } from './useUploadPatientFiles'
import type { UploadedPhoto } from './takePhotoModal'

type SelectedPhoto = { file: File, dataUrl: string }

/**
 * Picks one JPEG/PNG and uploads it as a patient document. `onUploaded` gets the new file's
 * id and a local preview, for callers that link the photo to a record (e.g. mouth photo).
 */
const props = withDefaults(
  defineProps<{
    patientId: string
    onClose: () => void
    onUploaded?: (photo: UploadedPhoto) => void
    title?: string
    defaultDescription?: string
  }>(),
  { onUploaded: undefined, title: 'Upload Photo', defaultDescription: '' },
)

const selected = shallowRef<SelectedPhoto | null>(null)
const description = ref(props.defaultDescription)
const upload = useUploadPatientFiles(props.patientId)
const isUploading = upload.isPending

const pickFile = async (files: FileList) => {
  const file = files[0]
  if (!file) return
  const error = getImageFileError(file.size, file.type)
  if (error) {
    toast.error(`${file.name} - ${error}`, { toasterId: 'modal' })
    return
  }
  try {
    const dataUrl = await fileToDataUrl(file)
    selected.value = { file, dataUrl }
  } catch {
    toast.error(`${file.name} - Could not read file`, { toasterId: 'modal' })
  }
}

const handleUpload = () => {
  const picked = selected.value
  if (!picked) return
  upload.mutate([{ file: picked.file, description: description.value }], {
    onError: error => toast.error(error.message, { toasterId: 'modal' }),
    onSuccess: ([uploaded]) => {
      toast.success('Uploaded photo')
      props.onUploaded?.({ fileId: uploaded!.fileId, dataUrl: picked.dataUrl })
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
      <div
        v-if="selected"
        class="relative mx-auto aspect-square w-full max-w-xs overflow-hidden rounded-lg border border-slate-200 bg-slate-100"
      >
        <img
          alt="Selected mouth photo"
          loading="lazy"
          decoding="async"
          data-nimg="fill"
          class="object-cover"
          style="position:absolute;height:100%;width:100%;left:0;top:0;right:0;bottom:0;color:transparent"
          :src="selected.dataUrl"
        />
      </div>
      <FileDropzone
        v-else
        :on-files="pickFile"
        :disabled="isUploading"
        :accept="ALLOWED_IMAGE_TYPES.join(',')"
        :multiple="false"
        prompt="Drag and drop an image here, or click to select"
        hint="JPEG or PNG, up to 25 MB"
      />

      <template v-if="selected">
        <input
          type="text"
          aria-label="Photo description"
          placeholder="Add description..."
          :value="description"
          :disabled="isUploading"
          class="w-full rounded border border-slate-300 px-2 py-1 text-sm"
          @input="onDescriptionInput"
        />
        <Button
          colour="indigo"
          variant="outline"
          title="Choose another image"
          :disabled="isUploading"
          :on-click="() => (selected = null)"
          className="w-full"
        />
      </template>

      <Button
        colour="emerald"
        :title="isUploading ? 'Uploading...' : 'Upload'"
        :loading="isUploading"
        :disabled="!selected"
        :on-click="handleUpload"
        className="w-full"
      />
    </div>
  </Modal>
</template>
