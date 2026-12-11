<script setup lang="ts">
import { PhArrowsClockwise } from '@phosphor-icons/vue'
import { useDebounceFn, useElementSize } from '@vueuse/core'
import type { PDFDocumentLoadingTask, PDFDocumentProxy, RenderTask } from 'pdfjs-dist/legacy/build/pdf.mjs'
import { Button } from '@/components/ui/button'
import { pdfCanvasScale } from '~/utils/filePreview'
import { openPdf } from '~/utils/pdfjs'

/**
 * The pages of a PDF, one under the other, drawn by PDF.js. A page is drawn
 * when it comes near the screen and released when it is far from it, so a long
 * document does not fill a tablet's memory. `zoom` 1 fits the pages to the
 * width available (at most a comfortable reading width). The element that
 * scrolls the pages is the nearest ancestor marked `data-preview-scroll`.
 */
const props = defineProps<{ src: string, name: string, zoom: number }>()
const emit = defineEmits<{ loaded: [pages: number] }>()

/** Widest a page gets at zoom 1, in CSS pixels. */
const FIT_MAX = 920

const root = ref<HTMLElement>()
const { width: available } = useElementSize(root)
const pageWidth = computed(() => Math.round(Math.min(available.value, FIT_MAX) * props.zoom))

const status = ref<'loading' | 'ready' | 'error'>('loading')
const problem = ref('')
/** Each page's size in PDF points: the first page's until the page itself has been read. */
const pages = ref<{ width: number, height: number }[]>([])

let loadingTask: PDFDocumentLoadingTask | undefined
let pdf: PDFDocumentProxy | undefined
let abort: AbortController | undefined
let observer: IntersectionObserver | undefined
const canvases = new Map<number, HTMLCanvasElement>()
const near = new Set<number>()
/** Page number -> the CSS width it was last drawn for. */
const drawn = new Map<number, number>()
const tasks = new Map<number, RenderTask>()

function setCanvas(number: number, el: unknown) {
  const before = canvases.get(number)
  if (el instanceof HTMLCanvasElement) {
    if (before === el)
      return
    canvases.set(number, el)
    el.dataset.page = String(number)
    observer?.observe(el)
  }
  else if (before) {
    observer?.unobserve(before)
    canvases.delete(number)
  }
}

async function draw(number: number) {
  const width = pageWidth.value
  const doc = pdf
  if (!doc || !width || !near.has(number) || drawn.get(number) === width)
    return
  tasks.get(number)?.cancel()
  drawn.set(number, width)
  try {
    const page = await doc.getPage(number)
    // The zoom changed again, or the page left the screen, while it was read.
    if (drawn.get(number) !== width)
      return
    const size = page.getViewport({ scale: 1 })
    const known = pages.value[number - 1]
    if (known && (known.width !== size.width || known.height !== size.height))
      pages.value[number - 1] = { width: size.width, height: size.height }
    const viewport = page.getViewport({ scale: pdfCanvasScale(size, width, window.devicePixelRatio) })
    // Drawn off screen and copied over when done, so zooming does not blank the page meanwhile.
    const buffer = document.createElement('canvas')
    buffer.width = Math.ceil(viewport.width)
    buffer.height = Math.ceil(viewport.height)
    const task = page.render({ canvas: buffer, viewport })
    tasks.set(number, task)
    await task.promise
    if (tasks.get(number) === task)
      tasks.delete(number)
    const canvas = canvases.get(number)
    if (doc !== pdf || !canvas || drawn.get(number) !== width || !near.has(number))
      return
    canvas.width = buffer.width
    canvas.height = buffer.height
    canvas.getContext('2d')?.drawImage(buffer, 0, 0)
    buffer.width = 0
  }
  catch (error) {
    // Cancelled because the zoom changed or the page left the screen: drawn again when needed.
    if (drawn.get(number) === width)
      drawn.delete(number)
    if ((error as { name?: string })?.name !== 'RenderingCancelledException' && import.meta.dev)
      console.warn(`Couldn't draw page ${number}`, error)
  }
}

function release(number: number) {
  tasks.get(number)?.cancel()
  tasks.delete(number)
  drawn.delete(number)
  const canvas = canvases.get(number)
  if (canvas)
    canvas.width = canvas.height = 0
}

function onIntersect(entries: IntersectionObserverEntry[]) {
  for (const entry of entries) {
    const number = Number((entry.target as HTMLElement).dataset.page)
    if (entry.isIntersecting) {
      near.add(number)
      void draw(number)
    }
    else if (near.delete(number)) {
      release(number)
    }
  }
}

const redraw = useDebounceFn(() => {
  for (const number of near)
    void draw(number)
}, 120)
watch(pageWidth, () => redraw())

function closeDocument() {
  abort?.abort()
  for (const task of tasks.values())
    task.cancel()
  tasks.clear()
  drawn.clear()
  near.clear()
  pdf = undefined
  void loadingTask?.destroy()
  loadingTask = undefined
}

async function load() {
  closeDocument()
  status.value = 'loading'
  pages.value = []
  const controller = abort = new AbortController()
  try {
    const response = await fetch(props.src, { signal: controller.signal })
    if (!response.ok)
      throw Object.assign(new Error(`HTTP ${response.status}`), { status: response.status })
    const data = await response.arrayBuffer()
    let task: PDFDocumentLoadingTask
    let doc: PDFDocumentProxy
    let first: { width: number, height: number }
    try {
      task = await openPdf(data)
      if (controller.signal.aborted) {
        void task.destroy()
        return
      }
      loadingTask = task
      doc = await task.promise
      first = (await doc.getPage(1)).getViewport({ scale: 1 })
    }
    catch (error) {
      if (!controller.signal.aborted) {
        problem.value = (error as { name?: string })?.name === 'PasswordException'
          ? 'This PDF is protected by a password. Download it to open it.'
          : 'This PDF can\'t be shown here. Download it to open it.'
        status.value = 'error'
      }
      return
    }
    if (controller.signal.aborted || loadingTask !== task)
      return
    pdf = doc
    pages.value = Array.from({ length: doc.numPages }, () => ({ width: first.width, height: first.height }))
    status.value = 'ready'
    emit('loaded', doc.numPages)
  }
  catch (error) {
    if (controller.signal.aborted)
      return
    const code = (error as { status?: number })?.status
    problem.value = code === 404
      ? 'The file was not found. It may have been deleted.'
      : code === 401 || code === 403
        ? 'You can\'t open this file. Sign in again and retry.'
        : 'Couldn\'t load the PDF. Check the connection and try again.'
    status.value = 'error'
  }
}

onMounted(() => {
  // Pages within a screen's height of the visible part of the scrolling area are kept drawn.
  observer = new IntersectionObserver(onIntersect, {
    root: root.value?.closest<HTMLElement>('[data-preview-scroll]') ?? null,
    rootMargin: '100% 0px',
  })
  for (const canvas of canvases.values())
    observer.observe(canvas)
  watch(() => props.src, load, { immediate: true })
})

onBeforeUnmount(() => {
  observer?.disconnect()
  closeDocument()
})
</script>

<template>
  <div ref="root" class="w-full">
    <StateMessage v-if="status === 'loading'" kind="loading" message="Loading the PDF…" />
    <div v-else-if="status === 'error'" class="flex flex-col items-start gap-2 p-3">
      <StateMessage kind="error" :message="problem" />
      <Button variant="outline" size="sm" @click="load">
        <PhArrowsClockwise aria-hidden="true" /> Try again
      </Button>
    </div>
    <ol v-else class="mx-auto flex flex-col gap-2 py-2" :style="{ width: `${pageWidth}px` }">
      <li
        v-for="(page, i) in pages"
        :key="i"
        class="border border-border bg-white shadow-sm"
        :style="{ aspectRatio: `${page.width} / ${page.height}` }"
      >
        <canvas
          :ref="(el) => setCanvas(i + 1, el)"
          class="block size-full"
          role="img"
          :aria-label="`${props.name}, page ${i + 1} of ${pages.length}`"
        />
      </li>
    </ol>
  </div>
</template>
