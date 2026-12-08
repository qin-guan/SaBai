<script setup lang="ts">
import { computed, ref } from 'vue'
import { useFormContext, useWatch } from '~/classic/lib/form'
import { HiOutlineArrowUpTray, HiOutlineCamera } from '~/classic/icons'
import Button from '~/classic/components/interactive/Button/Button.vue'
import TakePhotoModal from '~/classic/components/patient-documents/TakePhotoModal.vue'
import type { UploadedPhoto } from '~/classic/components/patient-documents/takePhotoModal'
import UploadPhotoModal from '~/classic/components/patient-documents/UploadPhotoModal.vue'
import { mouthPhotoSrc } from './mouthPhotoSection'

/**
 * Takes or uploads the mouth photo and shows the current one. The photo uploads as a patient document
 * straight away (`POST /files`); its id goes into the form's `imageFileId`, which links it on save.
 *
 * Must be rendered inside a `FormProvider` whose values include `imageFileId` ("" = no photo).
 */
const props = defineProps<{
  patientId: string
  /** The saved consultation's photo id, "" if none. */
  savedFileId: string
}>()

const { control, setValue } = useFormContext<{ imageFileId: string }>()!
const imageFileId = useWatch({ control, name: 'imageFileId' })
const openModal = ref<'camera' | 'upload' | null>(null)
const pending = ref<UploadedPhoto | null>(null)

// Ids whose content failed to load, e.g. the file was deleted from the patient's documents.
const brokenIds = ref<string[]>([])

const src = computed(() => mouthPhotoSrc(imageFileId.value, pending.value))
const isBroken = computed(() => brokenIds.value.includes(imageFileId.value))
const isUnsaved = computed(
  () => imageFileId.value !== '' && imageFileId.value !== props.savedFileId,
)

const onUploaded = (photo: UploadedPhoto) => {
  pending.value = photo
  setValue('imageFileId', photo.fileId, { shouldDirty: true })
}

// next/image does not lazy-load data: and blob: sources.
const isLazy = computed(
  () => !!src.value && !src.value.startsWith('data:') && !src.value.startsWith('blob:'),
)

// next/image, given an `onError`, sets the mounted image's `src` to itself so an error from
// before mount is reported again; this also leaves the resolved (absolute) URL in the attribute.
const onImageMounted = (vnode: { el: unknown }) => {
  const img = vnode.el as HTMLImageElement | null
  if (img) img.src = img.src
}

const onImageError = () => {
  brokenIds.value = [...brokenIds.value, imageFileId.value]
}
</script>

<template>
  <div class="flex flex-col items-center gap-3">
    <div
      v-if="src && !isBroken"
      class="relative aspect-square w-full max-w-xs overflow-hidden rounded-lg border border-slate-200 bg-slate-100"
    >
      <img
        alt="Patient's mouth"
        :loading="isLazy ? 'lazy' : undefined"
        decoding="async"
        data-nimg="fill"
        class="object-cover"
        style="position:absolute;height:100%;width:100%;left:0;top:0;right:0;bottom:0;color:transparent"
        :src="src"
        @error="onImageError"
        @vue:mounted="onImageMounted"
      />
    </div>
    <p v-else class="text-sm text-slate-500">{{
      src
        ? "This photo is no longer available. It may have been deleted from the patient's documents."
        : 'No photo yet.'
    }}</p>
    <p v-if="isUnsaved" class="text-sm text-amber-700">
      Save the dental consultation to attach this photo.
    </p>
    <div class="flex w-full max-w-xs flex-col gap-2">
      <Button
        colour="emerald"
        :title="imageFileId !== '' ? 'Retake Photo' : 'Take Photo'"
        :onClick="() => (openModal = 'camera')"
      >
        <template #icon><HiOutlineCamera class="h-5 w-5" /></template>
      </Button>
      <Button colour="emerald" title="Upload Image" :onClick="() => (openModal = 'upload')">
        <template #icon><HiOutlineArrowUpTray class="h-5 w-5" /></template>
      </Button>
    </div>
    <!-- Portalled out of the dental <form> so Enter in the description box doesn't submit it. -->
    <Teleport v-if="openModal === 'camera'" to="body">
      <TakePhotoModal
        :patientId="patientId"
        title="Take Mouth Photo"
        defaultDescription="Mouth photo"
        :onUploaded="onUploaded"
        :onClose="() => (openModal = null)"
      />
    </Teleport>
    <Teleport v-if="openModal === 'upload'" to="body">
      <UploadPhotoModal
        :patientId="patientId"
        title="Upload Mouth Photo"
        defaultDescription="Mouth photo"
        :onUploaded="onUploaded"
        :onClose="() => (openModal = null)"
      />
    </Teleport>
  </div>
</template>
