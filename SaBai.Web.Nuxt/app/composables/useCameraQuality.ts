import type { Ref } from 'vue'
import { frameDifference, isGoodLight, isHoldingStill, meanLuma } from '~/utils/scanFace'

/** A live check: passed, failed, or `null` while it cannot be measured. */
export type CameraCheck = boolean | null

export interface CameraQuality {
  faceCentred: CameraCheck
  goodLight: CameraCheck
  holdingStill: CameraCheck
}

const SAMPLE_SIZE = 32
const SAMPLE_INTERVAL_MS = 300

/**
 * Live photo checks for the face scan, from a 32×32 sample of the preview a
 * few times a second (cheap enough for older tablets, and nothing leaves the
 * device). They are guidance only: capture never waits for them.
 *
 * - Good light: the sample's mean brightness is neither dark nor washed out.
 * - Holding still: the sample barely changed over the last two readings.
 * - Face centred: always `null` for now, see the TODO below.
 */
export function useCameraQuality(video: Ref<HTMLVideoElement | undefined>, active: () => boolean) {
  const quality = reactive<CameraQuality>({ faceCentred: null, goodLight: null, holdingStill: null })

  let timer: ReturnType<typeof setInterval> | null = null
  let canvas: HTMLCanvasElement | null = null
  let context: CanvasRenderingContext2D | null = null
  let previous: Uint8ClampedArray | null = null
  let stillReadings = 0

  function reset() {
    quality.goodLight = null
    quality.holdingStill = null
    quality.faceCentred = null
    previous = null
    stillReadings = 0
  }

  function sample() {
    const el = video.value
    if (!el || !el.videoWidth || el.readyState < 2)
      return
    if (!canvas) {
      canvas = document.createElement('canvas')
      canvas.width = SAMPLE_SIZE
      canvas.height = SAMPLE_SIZE
      context = canvas.getContext('2d', { willReadFrequently: true })
    }
    if (!context)
      return
    // The middle square of the frame, where the oval guide is.
    const side = Math.min(el.videoWidth, el.videoHeight)
    context.drawImage(el, (el.videoWidth - side) / 2, (el.videoHeight - side) / 2, side, side, 0, 0, SAMPLE_SIZE, SAMPLE_SIZE)
    const pixels = context.getImageData(0, 0, SAMPLE_SIZE, SAMPLE_SIZE).data

    quality.goodLight = isGoodLight(meanLuma(pixels))
    if (previous) {
      stillReadings = isHoldingStill(frameDifference(previous, pixels)) ? stillReadings + 1 : 0
      quality.holdingStill = stillReadings >= 2
    }
    previous = new Uint8ClampedArray(pixels)

    // TODO(face-scan): "Face centred" needs a face box from the live preview. The face
    // detector only runs on the server (POST /faces/detect, SCRFD), which is too slow to
    // call per frame and does not work offline. Wire this to an on-device detector when
    // one is added, and pass when the box's centre sits inside the oval guide
    // (cx 50%, cy 44%, rx 23%, ry 30% of the square preview). Until then it stays `null`
    // and its pill shows as "not checked".
    quality.faceCentred = null
  }

  function stop() {
    if (timer)
      clearInterval(timer)
    timer = null
  }

  watch(active, (on) => {
    stop()
    if (on) {
      reset()
      timer = setInterval(sample, SAMPLE_INTERVAL_MS)
    }
  }, { immediate: true })

  onBeforeUnmount(() => {
    stop()
    if (canvas) {
      // Release the sample canvas now (Safari caps canvas memory; see WebcamCapture).
      canvas.width = 0
      canvas.height = 0
    }
    canvas = null
    context = null
  })

  return quality
}
