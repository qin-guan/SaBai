<script setup lang="ts">
import {
  PhCaretLeft,
  PhCaretRight,
  PhDownloadSimple,
  PhMagnifyingGlassMinus,
  PhMagnifyingGlassPlus,
} from '@phosphor-icons/vue'
import { useElementSize } from '@vueuse/core'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { formatFileSize } from '~/utils/attachments'
import { PREVIEW_ZOOMS, stepZoom } from '~/utils/filePreview'

/**
 * Shows an image or a PDF over the page, so staff see a file without leaving
 * what they are doing (a download opens another app, and an installed app has
 * no tabs). Mounted once in the default layout and opened with
 * `openFilePreview` / `previewOnClick`. Several files can be paged through
 * (buttons, or the left and right arrow keys); Download saves the one shown.
 */
const { state, current, show, close } = useFilePreview()

const count = computed(() => state.value?.files.length ?? 0)
const index = computed(() => state.value?.index ?? 0)

const zoom = ref(1)
const pdfPages = ref<number>()
const imageState = ref<'loading' | 'ready' | 'error'>('loading')
const natural = ref({ width: 0, height: 0 })

watch(() => current.value?.url, () => {
  zoom.value = 1
  pdfPages.value = undefined
  imageState.value = 'loading'
  natural.value = { width: 0, height: 0 }
})

const scroller = ref<HTMLElement>()
const { width: areaWidth, height: areaHeight } = useElementSize(scroller)

/** The picture's size on screen: fitted to the area at zoom 1 (never enlarged past its own size), then multiplied. */
const imageSize = computed(() => {
  const { width, height } = natural.value
  if (!width || !height || !areaWidth.value || !areaHeight.value)
    return undefined
  const fit = Math.min(areaWidth.value / width, areaHeight.value / height, 1)
  return { width: `${Math.round(width * fit * zoom.value)}px`, height: `${Math.round(height * fit * zoom.value)}px` }
})

function onImageLoad(event: Event) {
  const img = event.target as HTMLImageElement
  natural.value = { width: img.naturalWidth, height: img.naturalHeight }
  imageState.value = 'ready'
}

const description = computed(() => {
  const file = current.value
  if (!file)
    return ''
  const parts = [file.kind === 'pdf' ? 'PDF' : 'Image']
  if (pdfPages.value)
    parts.push(pdfPages.value === 1 ? '1 page' : `${pdfPages.value} pages`)
  const size = file.sizeBytes === undefined ? '' : formatFileSize(file.sizeBytes)
  if (size)
    parts.push(size)
  if (count.value > 1)
    parts.unshift(`File ${index.value + 1} of ${count.value}`)
  return parts.join(' · ')
})

const canZoomOut = computed(() => zoom.value > PREVIEW_ZOOMS[0])
const canZoomIn = computed(() => zoom.value < PREVIEW_ZOOMS.at(-1)!)

function onKeydown(event: KeyboardEvent) {
  if (event.ctrlKey || event.metaKey || event.altKey)
    return
  if (event.key === 'ArrowLeft' && count.value > 1)
    show(index.value - 1)
  else if (event.key === 'ArrowRight' && count.value > 1)
    show(index.value + 1)
  else if (event.key === '+' || event.key === '=')
    zoom.value = stepZoom(zoom.value, 1)
  else if (event.key === '-')
    zoom.value = stepZoom(zoom.value, -1)
  else
    return
  event.preventDefault()
}
</script>

<template>
  <Dialog v-if="current" :open="true" @update:open="(open) => !open && close()">
    <DialogContent
      class="flex h-dvh max-h-dvh max-w-full flex-col gap-0 p-0 sm:h-[94dvh] sm:max-w-[min(96vw,72rem)]"
      data-file-preview
      @keydown="onKeydown"
    >
      <DialogHeader class="shrink-0 gap-0 border-b border-band-border bg-band px-4 py-2.5 pr-12 text-left">
        <DialogTitle class="truncate text-sm font-bold text-chrome" :title="current.name">
          {{ current.name }}
        </DialogTitle>
        <DialogDescription class="text-xs tabular-nums">
          {{ description }}
        </DialogDescription>
      </DialogHeader>

      <div class="flex shrink-0 flex-wrap items-center gap-1.5 border-b border-border bg-stripe px-3 py-1.5">
        <template v-if="count > 1">
          <Button
            variant="outline"
            size="icon-sm"
            class="touch:size-11"
            :disabled="index === 0"
            aria-label="Previous file"
            title="Previous file (Left arrow)"
            @click="show(index - 1)"
          >
            <PhCaretLeft aria-hidden="true" />
          </Button>
          <Button
            variant="outline"
            size="icon-sm"
            class="touch:size-11"
            :disabled="index >= count - 1"
            aria-label="Next file"
            title="Next file (Right arrow)"
            @click="show(index + 1)"
          >
            <PhCaretRight aria-hidden="true" />
          </Button>
        </template>
        <div class="ml-auto flex items-center gap-1.5">
          <Button
            variant="outline"
            size="icon-sm"
            class="touch:size-11"
            :disabled="!canZoomOut"
            aria-label="Zoom out"
            title="Zoom out (-)"
            @click="zoom = stepZoom(zoom, -1)"
          >
            <PhMagnifyingGlassMinus aria-hidden="true" />
          </Button>
          <span class="w-11 text-center text-xs tabular-nums" aria-live="polite">
            <span class="sr-only">Zoom </span>{{ Math.round(zoom * 100) }}%
          </span>
          <Button
            variant="outline"
            size="icon-sm"
            class="touch:size-11"
            :disabled="!canZoomIn"
            aria-label="Zoom in"
            title="Zoom in (+)"
            @click="zoom = stepZoom(zoom, 1)"
          >
            <PhMagnifyingGlassPlus aria-hidden="true" />
          </Button>
          <Button as-child variant="outline" size="sm" class="touch:h-11">
            <a :href="current.url" :download="current.name">
              <PhDownloadSimple aria-hidden="true" /> Download
            </a>
          </Button>
        </div>
      </div>

      <!-- Focusable so the arrow keys scroll it. -->
      <div
        ref="scroller"
        class="min-h-0 flex-1 overflow-auto overscroll-contain bg-muted outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
        tabindex="0"
        role="group"
        :aria-label="`Preview of ${current.name}`"
        data-preview-scroll
      >
        <PdfPages
          v-if="current.kind === 'pdf'"
          :key="current.url"
          :src="current.url"
          :name="current.name"
          :zoom="zoom"
          class="px-2"
          @loaded="pdfPages = $event"
        />
        <div v-else :key="current.url" class="flex min-h-full min-w-full">
          <StateMessage v-if="imageState === 'loading'" kind="loading" message="Loading the image…" class="absolute" />
          <div v-if="imageState === 'error'" class="p-3">
            <StateMessage kind="error" message="Couldn't load the image. Check the connection and try again, or download it." />
          </div>
          <img
            v-else
            :src="current.url"
            :alt="current.name"
            class="m-auto block max-w-none"
            :class="[zoom > 1 ? 'cursor-zoom-out' : 'cursor-zoom-in', imageState === 'loading' && 'invisible']"
            :style="imageSize ?? { width: '1px', height: '1px' }"
            decoding="async"
            data-preview-image
            @load="onImageLoad"
            @error="imageState = 'error'"
            @click="zoom = zoom > 1 ? 1 : 2"
          >
        </div>
      </div>
    </DialogContent>
  </Dialog>
</template>
