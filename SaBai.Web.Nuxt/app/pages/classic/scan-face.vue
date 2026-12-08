<script setup lang="ts">
import { ref } from 'vue'
import WebcamInput from '~/classic/components/interactive/inputs/WebcamInput.vue'
import LinkExistingPatient from '~/classic/components/scanFace/LinkExistingPatient.vue'
import MatchingPatients from '~/classic/components/scanFace/MatchingPatients.vue'
import RegistrationPage from '~/classic/components/scanFace/RegistrationPage.vue'
import { Mode } from '~/classic/types/scan'
import Breadcrumbs from '~/classic/components/Breadcrumbs.vue'
import { paths } from '~/classic/utils/paths'

definePageMeta({ layout: 'classic' })

const cameraIsOpen = ref(false)
const setCameraIsOpen = (isOpen: boolean) => {
  cameraIsOpen.value = isOpen
}
const imgDetails = ref<string | null>(null)
const setImgDetails = (picture: string | null) => {
  imgDetails.value = picture
}

const mode = ref<Mode>(Mode.MATCHING)
const setMode = (next: Mode) => {
  mode.value = next
}

function handlePictureCapture(picture: string | null) {
  setImgDetails(picture)
}
</script>

<template>
  <div class="min-h-screen bg-slate-50 p-8">
    <Breadcrumbs :items="[{ label: 'Home', href: paths.home() }, { label: 'Scan Face' }]" />
    <div class="max-w-7xl">
      <h1 class="text-3xl font-bold text-slate-900">Scan Face</h1>
      <div class="flex flex-col space-y-2">
        <WebcamInput
          :image-details="imgDetails"
          :set-image-details="handlePictureCapture"
          :camera-is-open-callback="(isOpen: boolean) => setCameraIsOpen(isOpen)"
          :size="400"
        />
      </div>

      <RegistrationPage
        v-if="mode === Mode.REGISTERING"
        :img-details="imgDetails"
        :set-img-details="setImgDetails"
        :set-mode="setMode"
      />

      <MatchingPatients
        v-if="mode === Mode.MATCHING && imgDetails"
        :key="imgDetails"
        :img-details="imgDetails"
        :set-mode="setMode"
      />

      <LinkExistingPatient
        v-if="mode === Mode.MANUAL && imgDetails"
        :img-details="imgDetails"
        :set-img-details="setImgDetails"
        :set-mode="setMode"
      />
    </div>
  </div>
</template>
