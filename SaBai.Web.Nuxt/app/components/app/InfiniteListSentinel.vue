<script setup lang="ts">
import { useIntersectionObserver } from '@vueuse/core'
import { Button } from '@/components/ui/button'

/**
 * The end of a list rendered a page at a time (`useIncrementalList`, or an
 * infinite query). It asks for the next page (`more`) when it comes within
 * about a screen of the viewport, so scrolling never reaches the end, and
 * again after each page while it is still that close (a tall screen, short
 * rows). The button does the same for keyboard users, and says how many rows
 * are shown so far.
 */
const props = withDefaults(defineProps<{
  hasMore: boolean
  /** Rows shown so far. */
  shown: number
  /** All rows, when known (not for lists paged by the server). */
  total?: number
  /** A page is being fetched (server-paged lists). */
  loading?: boolean
  /** What the rows are, for "Showing 50 of 2,000 patients". */
  noun?: string
  /** Load on scroll; off after a failed fetch, so it is not retried in a loop. */
  auto?: boolean
  /** Button text. */
  label?: string
}>(), { loading: false, auto: true, noun: 'rows', label: 'Show more' })
const emit = defineEmits<{ more: [] }>()

/** How far below the viewport the next page starts loading. */
const MARGIN_PX = 800

const el = ref<HTMLElement>()
const inView = ref(false)
useIntersectionObserver(
  el,
  ([entry]) => {
    inView.value = !!entry?.isIntersecting
  },
  { rootMargin: `0px 0px ${MARGIN_PX}px 0px` },
)

/** Measured now (the observer reports a frame late, after rows were added). */
function nearViewport() {
  const rect = el.value?.getBoundingClientRect()
  // A list in a collapsed panel has no box: nothing to load.
  if (!rect || (rect.width === 0 && rect.height === 0))
    return false
  return rect.top < window.innerHeight + MARGIN_PX
}

watch(
  [inView, () => props.shown, () => props.loading, () => props.hasMore],
  async () => {
    if (!props.auto || !inView.value || props.loading || !props.hasMore)
      return
    await nextTick()
    if (props.auto && !props.loading && props.hasMore && nearViewport())
      emit('more')
  },
  { flush: 'post' },
)

const fmt = new Intl.NumberFormat()
const status = computed(() =>
  props.total === undefined
    ? `Showing ${fmt.format(props.shown)} ${props.noun}`
    : `Showing ${fmt.format(props.shown)} of ${fmt.format(props.total)} ${props.noun}`,
)
</script>

<template>
  <div
    v-if="props.hasMore || props.loading"
    ref="el"
    class="flex flex-col items-center gap-1.5 border-t border-border p-3"
    data-list-sentinel
  >
    <Button variant="outline" size="sm" class="touch:h-10" :disabled="props.loading" @click="emit('more')">
      {{ props.loading ? 'Loading…' : props.label }}
    </Button>
    <p class="text-xs text-muted-foreground tabular-nums touch:text-sm">
      {{ status }}
    </p>
  </div>
</template>
