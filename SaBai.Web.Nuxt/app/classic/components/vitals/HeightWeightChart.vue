<script setup lang="ts">
import { computed, onMounted, onUnmounted, useTemplateRef, watch } from 'vue'
import {
  GROWTH_CHART_MIN_HEIGHT_CM,
  GROWTH_CHART_MIN_WEIGHT_KG,
} from '~/classic/lib/constants/vitals'
import { TextNodes } from '~/classic/components/scanFace/textNodes'

// Pixel offsets calibrated to match the printed grid on each chart image.
const CHART_CONFIG = {
  male: {
    src: '/boyhwgraph.png',
    xOrigin: 95,
    xStep: 23.5,
    weightOrigin: 765,
    weightScale: 4.52,
    heightOrigin: 607,
    heightScale: 4.52,
  },
  female: {
    src: '/girlhwgraph.png',
    xOrigin: 115,
    xStep: 22.67,
    weightOrigin: 742,
    weightScale: 4.25,
    heightOrigin: 593,
    heightScale: 4.25,
  },
} as const

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  ctx.beginPath()
  ctx.moveTo(x + r, y)
  ctx.lineTo(x + w - r, y)
  ctx.quadraticCurveTo(x + w, y, x + w, y + r)
  ctx.lineTo(x + w, y + h - r)
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h)
  ctx.lineTo(x + r, y + h)
  ctx.quadraticCurveTo(x, y + h, x, y + h - r)
  ctx.lineTo(x, y + r)
  ctx.quadraticCurveTo(x, y, x + r, y)
  ctx.closePath()
}

function drawCross(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  color: string,
  size = 3,
) {
  ctx.strokeStyle = color
  ctx.lineWidth = 2
  ctx.beginPath()
  ctx.moveTo(cx - size, cy - size)
  ctx.lineTo(cx + size, cy + size)
  ctx.stroke()
  ctx.moveTo(cx + size, cy - size)
  ctx.lineTo(cx - size, cy + size)
  ctx.stroke()
}

function drawLabel(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  text: string,
  color: string,
  crossSize = 3,
) {
  const W = 75,
    H = 25,
    R = 5
  const x = cx + crossSize
  const y = cy - crossSize - H / 2

  ctx.fillStyle = 'rgba(255, 255, 255, 0.75)'
  drawRoundedRect(ctx, x, y, W, H, R)
  ctx.fill()

  ctx.fillStyle = color
  ctx.font = '14px Arial'
  ctx.fillText(text, x + 5, cy - crossSize)
}

type Props = {
  age: number
  height: number | null
  weight: number | null
  gender: 'male' | 'female'
}

const props = defineProps<Props>()

const canvasRef = useTemplateRef<HTMLCanvasElement>('canvasRef')

const hasValues = computed(
  () =>
    props.height !== null &&
    props.weight !== null &&
    !isNaN(props.height) &&
    !isNaN(props.weight),
)
const inRange = computed(
  () =>
    hasValues.value &&
    (props.height as number) >= GROWTH_CHART_MIN_HEIGHT_CM &&
    (props.weight as number) >= GROWTH_CHART_MIN_WEIGHT_KG,
)

let cleanup: (() => void) | undefined

const draw = () => {
  cleanup?.()
  cleanup = undefined

  const canvas = canvasRef.value
  const ctx = canvas?.getContext('2d')
  const { age, height, weight, gender } = props
  if (!canvas || !ctx || !inRange.value || height === null || weight === null) return

  const config = CHART_CONFIG[gender]
  // age axis starts at 2, weight axis at 10 kg, height axis at 80 cm
  const xPixel = config.xOrigin + (age - 2) * config.xStep
  const weightPixel = config.weightOrigin - (weight - 10) * config.weightScale
  const heightPixel = config.heightOrigin - (height - 80) * config.heightScale

  const image = new Image()
  // Required so drawImage doesn't taint the canvas if the asset moves to a CDN.
  image.crossOrigin = 'anonymous'
  image.src = config.src
  image.onload = () => {
    ctx.clearRect(0, 0, canvas.width, canvas.height)
    ctx.drawImage(image, 0, 0)
    drawCross(ctx, xPixel, weightPixel, 'red')
    drawLabel(ctx, xPixel, weightPixel, `${weight} kg`, 'red')
    drawCross(ctx, xPixel, heightPixel, 'blue')
    drawLabel(ctx, xPixel, heightPixel, `${height} cm`, 'blue')
  }

  cleanup = () => {
    image.onload = null
  }
}

// React: useEffect(..., [age, weight, height, gender, inRange]), after the canvas is rendered.
onMounted(draw)
watch(
  [() => props.age, () => props.weight, () => props.height, () => props.gender, inRange],
  draw,
  { flush: 'post' },
)
onUnmounted(() => cleanup?.())
</script>

<template>
  <p v-if="!hasValues" class="text-sm text-slate-500">
    Enter height and weight to plot the growth chart.
  </p>

  <p v-else-if="!inRange" class="text-sm text-slate-500">
    <TextNodes
      :parts="[
        'Growth chart only plots heights from ',
        String(GROWTH_CHART_MIN_HEIGHT_CM),
        ' cm and weights from ',
        String(GROWTH_CHART_MIN_WEIGHT_KG),
        ' kg.',
      ]"
    />
  </p>

  <!-- Dimensions must match the PNG size so drawImage fills the canvas exactly. -->
  <canvas v-else ref="canvasRef" :width="600" :height="800" class="w-full h-auto" />
</template>
