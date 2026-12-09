<script setup lang="ts">
import { onMounted, onUnmounted, ref } from 'vue'
import toast from '~/classic/lib/toast'
import { ALLOWED_FILE_TYPES } from '~/classic/lib/constants/files'
import { readPickedFile } from '~/utils/attachments'

/** A drop zone that also opens the file picker when clicked. */
const props = withDefaults(
  defineProps<{
    onFiles: (files: File[]) => void
    disabled: boolean
    accept?: string
    multiple?: boolean
    prompt?: string
    hint?: string
  }>(),
  {
    accept: ALLOWED_FILE_TYPES.join(','),
    multiple: true,
    prompt: 'Drag and drop files here, or click to select files',
    hint: 'PDF, JPEG, PNG or DOCX, up to 25 MB each',
  },
)

const isDragging = ref(false)

// A file dropped outside the zone would open in the tab and lose anything unsaved on the
// page (e.g. a consult form), so ignore stray drops while the zone is on screen.
const ignore = (e: DragEvent) => e.preventDefault()
onMounted(() => {
  window.addEventListener('dragover', ignore)
  window.addEventListener('drop', ignore)
})
onUnmounted(() => {
  window.removeEventListener('dragover', ignore)
  window.removeEventListener('drop', ignore)
})

function onDragOver(e: DragEvent) {
  e.preventDefault()
  if (!props.disabled) isDragging.value = true
}

// Hands over in-memory copies: the files wait in the modal until "Upload" is pressed, and
// Safari may drop a picked file by then (see `readPickedFile`).
async function handOver(picked: File[]) {
  const files: File[] = []
  for (const file of picked) {
    try {
      files.push(await readPickedFile(file))
    } catch {
      toast.error(`${file.name} - Could not read file. Choose it again.`, { toasterId: 'modal' })
    }
  }
  if (files.length > 0) props.onFiles(files)
}

function onDrop(e: DragEvent) {
  e.preventDefault()
  isDragging.value = false
  if (!props.disabled && e.dataTransfer) void handOver(Array.from(e.dataTransfer.files))
}

async function onChange(e: Event) {
  const target = e.target as HTMLInputElement
  await handOver(Array.from(target.files ?? []))
  // Lets the same file be picked again after it's removed. Only once the copies are made.
  target.value = ''
}
</script>

<template>
  <label
    :class="[
      'relative overflow-clip rounded-lg border-2 border-dashed p-4 text-center transition-colors focus-within:ring-2 focus-within:ring-indigo-400',
      disabled
        ? 'cursor-not-allowed border-slate-200 bg-slate-50 opacity-60'
        : isDragging
          ? 'cursor-pointer border-indigo-400 bg-indigo-50'
          : 'cursor-pointer border-slate-300 bg-slate-50 hover:bg-slate-100',
    ]"
    @dragover="onDragOver"
    @dragleave="isDragging = false"
    @drop="onDrop"
  >
    <input
      type="file"
      :multiple="multiple"
      :accept="accept"
      class="sr-only"
      :disabled="disabled"
      @change="onChange"
    />
    <p class="text-slate-600">{{ prompt }}</p>
    <p class="mt-1 text-sm text-slate-500">{{ hint }}</p>
  </label>
</template>
