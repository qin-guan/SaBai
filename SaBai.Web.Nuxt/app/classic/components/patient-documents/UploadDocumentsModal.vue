<script setup lang="ts">
import { shallowRef } from 'vue'
import toast from '~/classic/lib/toast'
import Modal from '~/classic/components/interactive/Modal.vue'
import ModalToast from '~/classic/components/interactive/ModalToast.vue'
import Button from '~/classic/components/interactive/Button/Button.vue'
import { getFileError } from '~/classic/lib/utils/files'
import FileDropzone from './FileDropzone.vue'
import SelectedFileRow from './SelectedFileRow.vue'
import { useUploadPatientFiles } from './useUploadPatientFiles'

type SelectedFile = { file: File, description: string }

const isSameFile = (a: File, b: File) =>
  a.name === b.name && a.size === b.size && a.lastModified === b.lastModified

/** Picks files with descriptions and uploads them. Failed files stay in the list to retry. */
const props = withDefaults(
  defineProps<{
    patientId: string
    /** Also attach each file to this visit's dental consultation. */
    visitId?: string
    title?: string
    onClose: () => void
  }>(),
  { visitId: undefined, title: 'Upload Document' },
)

const selected = shallowRef<SelectedFile[]>([])
const setSelected = (update: (prev: SelectedFile[]) => SelectedFile[]) => {
  selected.value = update(selected.value)
}
const upload = useUploadPatientFiles(props.patientId, props.visitId)
const isUploading = upload.isPending

// Rejects invalid files before they are uploaded, and skips files already in the list.
const addFiles = (files: FileList) => {
  const valid = Array.from(files).filter((file) => {
    const error = getFileError(file.size, file.type)
    if (error) toast.error(`${file.name} - ${error}`, { toasterId: 'modal' })
    return !error
  })
  setSelected(prev => [
    ...prev,
    ...valid
      .filter(file => !prev.some(p => isSameFile(p.file, file)))
      .map(file => ({ file, description: '' })),
  ])
}

const updateDescription = (index: number, description: string) =>
  setSelected(prev =>
    prev.map((item, i) => (i === index ? { ...item, description } : item)),
  )

const removeFile = (index: number) =>
  setSelected(prev => prev.filter((_, i) => i !== index))

const handleUpload = () =>
  upload.mutate(selected.value, {
    onError: (error) => {
      // Keep only the failed files so they can be retried.
      selected.value = error.failures.map(({ item }) => item)
      toast.error(error.message, { toasterId: 'modal' })
    },
    onSuccess: (_data, items) => {
      const count = items.length
      toast.success(`Uploaded ${count} file${count === 1 ? '' : 's'}`)
      props.onClose()
    },
  })
</script>

<template>
  <!-- Closing mid-upload would hide any failure message. -->
  <Modal
    :title="title"
    :on-close="() => !isUploading && onClose()"
    maxWidthClassName="max-w-2xl"
  >
    <ModalToast />
    <div class="flex flex-col gap-4">
      <ul
        v-if="selected.length > 0"
        class="flex max-h-[50vh] flex-col divide-y divide-slate-100 overflow-y-auto rounded-lg border border-slate-200"
      >
        <!-- Key is unique, since the same file can't be added twice. -->
        <SelectedFileRow
          v-for="(item, index) in selected"
          :key="`${item.file.name}-${item.file.size}-${item.file.lastModified}`"
          :file="item.file"
          :description="item.description"
          :disabled="isUploading"
          :on-description-change="(text: string) => updateDescription(index, text)"
          :on-remove="() => removeFile(index)"
        />
      </ul>

      <FileDropzone :on-files="addFiles" :disabled="isUploading" />

      <Button
        colour="emerald"
        :title="isUploading ? 'Uploading...' : 'Upload'"
        :loading="isUploading"
        :disabled="selected.length === 0"
        :on-click="handleUpload"
        className="w-full"
      />
    </div>
  </Modal>
</template>
