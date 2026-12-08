<script setup lang="ts">
import { ref, useTemplateRef, watch } from 'vue'
import toast from '~/classic/lib/toast'
import Button from '~/classic/components/interactive/Button/Button.vue'
import { TextNodes } from '~/classic/components/scanFace/textNodes'

const videoConstraints = {
  width: 720,
  height: 720,
  facingMode: 'environment',
}

const props = withDefaults(
  defineProps<{
    imageDetails: string | null
    setImageDetails: (picture: string | null) => void
    cameraIsOpenCallback?: (isOpen: boolean) => void
    size?: number
    /** Open the camera immediately when no image is captured. */
    autoOpenCamera?: boolean
    label?: string
    /** Shows the red required asterisk next to the label. */
    required?: boolean
  }>(),
  {
    cameraIsOpenCallback: undefined,
    size: 250,
    autoOpenCamera: true,
    label: 'Photo',
    required: true,
  },
)

const cameraIsOpen = ref(props.autoOpenCamera)
const setCameraIsOpen = (isOpen: boolean) => {
  cameraIsOpen.value = isOpen
}

// Until the browser hands us a live media stream, `getScreenshot()` returns
// null (see `getScreenshot`/`getCanvas` below). Without tracking that,
// clicking Capture silently does nothing. Track readiness and the last error
// from the camera so the failure is visible instead.
const cameraReady = ref(false)
const cameraError = ref<string | null | undefined>(null)

const openCamera = () => {
  // Fresh stream, so wait for `onUserMedia` again before allowing capture.
  cameraReady.value = false
  cameraError.value = null
  setCameraIsOpen(true)
}

/*
 * The <video> below is what react-webcam 7.2 renders for
 * `<Webcam audio={false} width="100%" screenshotFormat="image/jpeg"
 * screenshotQuality={1} videoConstraints={videoConstraints} id="webcam" />`,
 * with the parts of its lifecycle this component uses: ask for the camera when
 * the video mounts, stop the tracks when it unmounts, and `getScreenshot()`.
 */
const videoRef = useTemplateRef<HTMLVideoElement>('video')

interface Webcam {
  video: HTMLVideoElement
  hasUserMedia: boolean
  unmounted: boolean
  stream?: MediaStream
  canvas: HTMLCanvasElement | null
  ctx: CanvasRenderingContext2D | null
}
let webcam: Webcam | null = null

function onUserMedia() {
  cameraReady.value = true
  cameraError.value = null
}

function onUserMediaError(error: string | DOMException) {
  cameraReady.value = false
  cameraError.value = typeof error === 'string' ? error : error?.message
}

function hasGetUserMedia() {
  return !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia)
}

function stopMediaStream(stream: MediaStream | undefined) {
  if (stream) {
    stream.getVideoTracks().map((track) => {
      stream.removeTrack(track)
      track.stop()
    })
    stream.getAudioTracks().map((track) => {
      stream.removeTrack(track)
      track.stop()
    })
  }
}

function requestUserMedia(instance: Webcam) {
  navigator.mediaDevices
    .getUserMedia({ video: videoConstraints })
    .then((stream) => {
      if (instance.unmounted) {
        stopMediaStream(stream)
      } else {
        instance.stream = stream
        instance.video.srcObject = stream
        instance.hasUserMedia = true
        onUserMedia()
      }
    })
    .catch((e) => {
      instance.hasUserMedia = false
      onUserMediaError(e)
    })
}

watch(
  videoRef,
  (video, _previous, onCleanup) => {
    if (!video) return
    // Vue sets `muted` as a property only; React also writes the attribute.
    video.setAttribute('muted', '')
    const instance: Webcam = {
      video,
      hasUserMedia: false,
      unmounted: false,
      canvas: null,
      ctx: null,
    }
    webcam = instance
    onCleanup(() => {
      instance.unmounted = true
      if (instance.hasUserMedia) {
        stopMediaStream(instance.stream)
      }
      if (webcam === instance) webcam = null
    })

    if (!hasGetUserMedia()) {
      onUserMediaError('getUserMedia not supported')
      return
    }
    requestUserMedia(instance)
  },
  { flush: 'post' },
)

function getCanvas(instance: Webcam) {
  const { video } = instance
  if (!instance.hasUserMedia || !video.videoHeight) return null

  if (!instance.ctx) {
    const aspectRatio = video.videoWidth / video.videoHeight

    const canvasWidth = video.clientWidth
    const canvasHeight = canvasWidth / aspectRatio

    instance.canvas = document.createElement('canvas')
    instance.canvas.width = canvasWidth
    instance.canvas.height = canvasHeight
    instance.ctx = instance.canvas.getContext('2d')
  }

  const { ctx, canvas } = instance

  if (ctx && canvas) {
    ctx.imageSmoothingEnabled = true
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height)
  }

  return canvas
}

function getScreenshot() {
  if (!webcam || !webcam.hasUserMedia) return null

  const canvas = getCanvas(webcam)
  // Quality 1 makes a file several times larger for no visible gain.
  return canvas && canvas.toDataURL('image/jpeg', 0.85)
}

const webcamCapture = () => {
  const imgSrc = getScreenshot() ?? null
  if (!imgSrc) {
    toast.error(cameraError.value ?? "Camera isn't ready yet. Allow camera access and try again.")
    return
  }
  props.setImageDetails(imgSrc)
}

watch(
  [cameraIsOpen, () => props.cameraIsOpenCallback],
  () => {
    if (props.cameraIsOpenCallback) props.cameraIsOpenCallback(cameraIsOpen.value)
  },
  { immediate: true },
)

watch(
  [() => props.imageDetails, () => props.autoOpenCamera],
  () => {
    // close camera if image is already available (either photo just taken, or
    // photo is already available when you open registration modal)
    if (props.imageDetails) setCameraIsOpen(false)
    // open camera automatically if there is no image (unless opted out)
    else if (props.autoOpenCamera) setCameraIsOpen(true)
  },
  { immediate: true },
)
</script>

<template>
  <div class="flex flex-col items-center">
    <label class="block text-sm font-medium">{{ label }}<span v-if="required" class="text-red-500">*</span></label>
    <div
      v-if="!cameraIsOpen"
      class="relative flex items-center justify-center bg-gray-400 w-full aspect-square"
      :style="{ maxWidth: `${size}px` }"
    >
      <img
        v-if="imageDetails != null"
        alt=""
        decoding="async"
        data-nimg="fill"
        style="position: absolute; height: 100%; width: 100%; left: 0; top: 0; right: 0; bottom: 0; color: transparent"
        :src="imageDetails"
      />
    </div>

    <div
      v-if="cameraIsOpen"
      class="flex flex-col items-center justify-center space-y-2 w-full"
      :style="{ maxWidth: `${size}px` }"
    >
      <video id="webcam" ref="video" autoplay muted playsinline width="100%" />
      <Button title="Capture" colour="emerald" :disabled="!cameraReady" :on-click="webcamCapture" />
      <p v-if="cameraError" class="text-center text-sm text-red-500"><TextNodes :parts="['Camera unavailable: ', cameraError]" /></p>
    </div>
    <div class="mt-6 flex items-center justify-center">
      <template v-if="!cameraIsOpen">
        <Button v-if="imageDetails == null" colour="emerald" title="Take Photo" :on-click="openCamera" />
        <Button
          v-else
          colour="red"
          title="Retake Photo"
          :on-click="
            () => {
              openCamera()
              setImageDetails(null)
            }
          "
        />
      </template>
      <!-- don't show cancel button when there is no image captured yet -->
      <Button
        v-else-if="imageDetails != null"
        colour="red"
        title="Cancel"
        :on-click="() => setCameraIsOpen(false)"
      />
    </div>
  </div>
</template>
