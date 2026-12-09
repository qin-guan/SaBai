<script setup lang="ts">
import { PhCamera, PhCameraRotate, PhCheck, PhMinus, PhUploadSimple } from '@phosphor-icons/vue'
import { toast } from 'vue-sonner'
import { Button } from '@/components/ui/button'
import { imageFileToDataUrl } from '~/utils/scanFace'

/**
 * The Scan Face camera: live preview with the oval face guide, live photo
 * checks over the top, and the controls over the bottom so the whole flow
 * fits on one screen. The camera opens by itself while there is no photo and
 * closes once one is taken or uploaded.
 *
 * Keyboard: C takes the photo, and once taken, C (or R) retakes it.
 */
const image = defineModel<string | null>({ default: null })

const root = ref<HTMLElement>()
const video = ref<HTMLVideoElement>()
const fileInput = ref<HTMLInputElement>()
const cameraIsOpen = ref(!image.value)
const cameraReady = ref(false)
const cameraError = ref<string | null>(null)
const facingMode = ref<'environment' | 'user'>('environment')
let stream: MediaStream | null = null

const quality = useCameraQuality(video, () => cameraIsOpen.value && cameraReady.value)
const checks = computed(() => [
  { key: 'centred', label: 'Face centred', passed: quality.faceCentred },
  { key: 'light', label: 'Good light', passed: quality.goodLight },
  { key: 'still', label: 'Holding still', passed: quality.holdingStill },
])
// The oval turns green when every check that can be measured passes.
const looksGood = computed(() => {
  const known = checks.value.filter(c => c.passed !== null)
  return known.length > 0 && known.every(c => c.passed)
})

function stopStream() {
  stream?.getTracks().forEach(t => t.stop())
  stream = null
  cameraReady.value = false
}

async function startStream() {
  stopStream()
  cameraError.value = null
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: { width: 720, height: 720, facingMode: facingMode.value },
    })
    if (!cameraIsOpen.value) {
      stopStream()
      return
    }
    await nextTick()
    if (video.value) {
      video.value.srcObject = stream
      await video.value.play().catch(() => {})
      cameraReady.value = true
    }
  }
  catch (error) {
    cameraReady.value = false
    cameraError.value = error instanceof Error ? error.message : String(error)
  }
}

watch(cameraIsOpen, open => (open ? startStream() : stopStream()), { immediate: true })
// Close the camera when a photo arrives; reopen it when the photo is cleared.
watch(image, value => (cameraIsOpen.value = !value))
onBeforeUnmount(stopStream)

function switchCamera() {
  facingMode.value = facingMode.value === 'environment' ? 'user' : 'environment'
  startStream()
}

function capture() {
  const el = video.value
  if (!el || !cameraReady.value || !el.videoWidth) {
    toast.error(cameraError.value ?? 'Camera isn\'t ready yet. Allow camera access and try again.')
    return
  }
  const canvas = document.createElement('canvas')
  canvas.width = el.videoWidth
  canvas.height = el.videoHeight
  const context = canvas.getContext('2d')
  context?.drawImage(el, 0, 0)
  // Quality 1 makes a file several times larger for no visible gain.
  const dataUrl = context ? canvas.toDataURL('image/jpeg', 0.85) : ''
  // Safari caps the memory of all canvases together; release this one now (see WebcamCapture).
  canvas.width = 0
  canvas.height = 0
  if (!isImageDataUrl(dataUrl)) {
    toast.error('Couldn\'t take the photo. Try again.')
    return
  }
  image.value = dataUrl
}

function retake() {
  image.value = null
}

async function onFileChosen(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file)
    return
  try {
    const dataUrl = await imageFileToDataUrl(file)
    if (!isImageDataUrl(dataUrl))
      throw new Error('The photo couldn\'t be read. Try another one.')
    image.value = dataUrl
  }
  catch (error) {
    toast.error(error instanceof Error ? error.message : 'The photo couldn\'t be read. Try another one.')
  }
}

useKeyShortcut('c', () => (image.value ? retake() : capture()), {
  enabled: () => !!image.value || (cameraIsOpen.value && cameraReady.value),
  scope: root,
})
useKeyShortcut('r', retake, { enabled: () => !!image.value, scope: root })
</script>

<template>
  <div ref="root" class="relative overflow-hidden rounded-lg bg-[#262d4b]">
    <!--
      The preview fills the whole box (no bars at the sides) and is never
      taller than the screen leaves room for; the controls float over its
      bottom edge. The saved photo is the full camera frame, so it can show a
      little more than the preview's crop, never less.
    -->
    <div
      class="relative h-[max(18rem,min(calc(100dvh-15rem),125vw))] w-full overflow-hidden lg:h-[clamp(20rem,calc(100dvh-16rem),44rem)]"
    >
      <video
        v-if="cameraIsOpen"
        ref="video"
        autoplay
        playsinline
        muted
        class="size-full object-cover"
        aria-label="Camera preview"
      />
      <img v-else-if="image" :src="image" alt="Photo just taken" class="size-full object-cover">

      <!-- Head guide: line the face up inside the oval, shoulders below it. -->
      <svg
        v-if="cameraIsOpen"
        class="pointer-events-none absolute inset-0 size-full"
        viewBox="0 0 100 100"
        preserveAspectRatio="xMidYMid meet"
        aria-hidden="true"
        data-testid="head-guide"
      >
        <!-- The oval keeps its shape at any box size; the dimming reaches past the viewBox to every edge. -->
        <defs>
          <mask id="scan-head-guide-mask" maskUnits="userSpaceOnUse" x="-500" y="-500" width="1100" height="1100">
            <rect x="-500" y="-500" width="1100" height="1100" fill="white" />
            <ellipse cx="50" cy="44" rx="23" ry="30" fill="black" />
          </mask>
        </defs>
        <rect x="-500" y="-500" width="1100" height="1100" fill="black" fill-opacity="0.35" mask="url(#scan-head-guide-mask)" />
        <ellipse
          cx="50"
          cy="44"
          rx="23"
          ry="30"
          fill="none"
          :stroke="looksGood ? '#86efac' : 'white'"
          :stroke-width="looksGood ? 1 : 0.8"
          :stroke-dasharray="looksGood ? undefined : '3 2'"
          class="transition-[stroke] motion-reduce:transition-none"
        />
      </svg>

      <!-- Live checks: guidance only, they never block the capture. -->
      <ul
        v-if="cameraIsOpen ? cameraReady : !!image"
        class="absolute inset-x-3 top-3 flex flex-wrap gap-1.5"
        aria-label="Photo checks"
      >
        <li
          v-for="check in checks"
          :key="check.key"
          class="inline-flex items-center gap-1 rounded-full bg-black/60 px-3 py-1.5 text-xs font-semibold text-white backdrop-blur-sm touch:text-sm"
          :title="check.passed === null ? 'Not checked on this device' : undefined"
        >
          <PhCheck v-if="check.passed" weight="bold" class="size-3.5 text-[#86efac]" aria-hidden="true" />
          <PhMinus v-else class="size-3.5 text-white/60" aria-hidden="true" />
          <span :class="check.passed === false && 'text-white/80'">{{ check.label }}</span>
          <span class="sr-only">{{ check.passed ? ': passed' : check.passed === false ? ': not yet' : ': not checked' }}</span>
        </li>
      </ul>

      <p
        v-if="cameraIsOpen && !cameraReady && !cameraError"
        class="absolute inset-x-0 top-1/2 -translate-y-1/2 text-center text-sm text-white"
        role="status"
      >
        Starting camera…
      </p>
      <div
        v-if="cameraIsOpen && cameraError"
        class="absolute inset-x-4 top-1/2 flex -translate-y-1/2 flex-col items-center gap-1 text-center text-sm text-white"
        role="alert"
      >
        <PhCamera class="size-8 text-white/70" aria-hidden="true" />
        <p class="font-semibold">
          Camera unavailable
        </p>
        <p class="text-xs text-white/80 touch:text-sm">
          {{ cameraError }}. Allow camera access, or upload a photo instead.
        </p>
      </div>

    </div>

    <!-- Controls over the bottom of the preview, on a fade so they read on any picture. -->
    <div class="absolute inset-x-0 bottom-0 flex items-center justify-center gap-5 bg-gradient-to-t from-black/75 via-black/40 to-transparent px-3 pt-12 pb-4">
        <Button
          variant="ghost"
          size="icon-lg"
          class="rounded-full border border-white/40 bg-black/40 text-white backdrop-blur-sm hover:bg-black/60 hover:text-white"
          aria-label="Switch camera"
          :disabled="!cameraIsOpen || (!cameraReady && !cameraError)"
          @click="switchCamera"
        >
          <PhCameraRotate class="size-5" aria-hidden="true" />
        </Button>
        <Button
          v-if="!image"
          size="lg"
          class="h-14 min-w-44 rounded-full px-7 text-base"
          :disabled="!cameraReady"
          @click="capture"
        >
          <PhCamera aria-hidden="true" /> Capture <ShortcutHint class="hidden kb:inline-flex" keys="C" />
        </Button>
        <Button
          v-else
          variant="outline"
          size="lg"
          class="h-14 min-w-44 rounded-full border-white bg-white px-7 text-base font-bold text-foreground hover:bg-white/90"
          @click="retake"
        >
          <span class="size-4 rounded-full bg-brand" aria-hidden="true" /> Retake <ShortcutHint class="hidden kb:inline-flex" keys="C" />
        </Button>
        <Button
          variant="ghost"
          size="icon-lg"
          class="rounded-full border border-white/40 bg-black/40 text-white backdrop-blur-sm hover:bg-black/60 hover:text-white"
          aria-label="Upload photo"
          @click="fileInput?.click()"
        >
          <PhUploadSimple class="size-5" aria-hidden="true" />
        </Button>
        <input
          ref="fileInput"
          type="file"
          accept="image/*"
          class="sr-only"
          tabindex="-1"
          aria-hidden="true"
          @change="onFileChosen"
        >
    </div>
  </div>
</template>
