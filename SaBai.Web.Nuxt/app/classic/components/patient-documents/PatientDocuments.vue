<script setup lang="ts">
import { ref } from 'vue'
import {
  HiOutlineArrowUpTray,
  HiOutlineCamera,
  HiOutlineEye,
} from '~/classic/icons'
import Button from '~/classic/components/interactive/Button/Button.vue'
import UploadDocumentsModal from './UploadDocumentsModal.vue'
import TakePhotoModal from './TakePhotoModal.vue'
import ViewDocumentsModal from './ViewDocumentsModal.vue'

/**
 * Upload Document and View Documents buttons for a patient. Self-contained so it can sit on
 * any page that shows a patient. `showTakePhoto` adds a button that uploads a camera photo.
 */
withDefaults(
  defineProps<{
    patientId: string
    showTakePhoto?: boolean
  }>(),
  { showTakePhoto: false },
)

const openModal = ref<'upload' | 'photo' | 'view' | null>(null)
const closeModal = () => {
  openModal.value = null
}
</script>

<template>
  <!-- Equal-width column: full width on mobile, as wide as the widest button from sm up. -->
  <div class="flex w-full flex-col gap-2 sm:w-auto">
    <Button
      colour="emerald"
      title="Upload Document"
      :on-click="() => (openModal = 'upload')"
    >
      <template #icon><HiOutlineArrowUpTray class="h-5 w-5" /></template>
    </Button>
    <Button
      v-if="showTakePhoto"
      colour="emerald"
      title="Take Photo"
      :on-click="() => (openModal = 'photo')"
    >
      <template #icon><HiOutlineCamera class="h-5 w-5" /></template>
    </Button>
    <Button
      colour="indigo"
      title="View Documents"
      :on-click="() => (openModal = 'view')"
    >
      <template #icon><HiOutlineEye class="h-5 w-5" /></template>
    </Button>
    <UploadDocumentsModal v-if="openModal === 'upload'" :patientId="patientId" :on-close="closeModal" />
    <TakePhotoModal v-if="openModal === 'photo'" :patientId="patientId" :on-close="closeModal" />
    <ViewDocumentsModal v-if="openModal === 'view'" :patientId="patientId" :on-close="closeModal" />
  </div>
</template>
