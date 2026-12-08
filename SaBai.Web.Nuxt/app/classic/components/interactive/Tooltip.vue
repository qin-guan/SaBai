<script setup lang="ts">
import { onUnmounted, ref, useTemplateRef, watch } from 'vue'
import { TOUCH_DISPLAY_MS } from './tooltip'

/**
 * Shows `content` in a bubble above the default slot.
 *
 * - Mouse: shown while the pointer is over the wrapper.
 * - Touch/pen: a tap shows it for `TOUCH_DISPLAY_MS`, or until the user taps
 *   somewhere else. Touch has no real hover, and the hover browsers emulate
 *   after a tap ends at different times, so it is not relied on.
 * - Keyboard: shown while focus is inside the wrapper.
 *
 * Pointer events are tracked on a wrapper, so it also works around disabled
 * inputs, which do not fire mouse events themselves.
 *
 * The bubble stays in the DOM (hidden) so the wrapped control can point
 * `aria-describedby` at `id` and screen readers still get the text.
 * @param id - id for the tooltip element, for `aria-describedby` on the control.
 * @param content - Text shown in the tooltip.
 */
defineProps<{
  id: string
  content: string
}>()

const isOpen = ref(false)
const wrapperRef = useTemplateRef<HTMLSpanElement>('wrapper')
let hideTimer: ReturnType<typeof setTimeout> | undefined

function show() {
  clearTimeout(hideTimer)
  isOpen.value = true
}

function hide() {
  clearTimeout(hideTimer)
  isOpen.value = false
}

function handlePointerEnter(event: PointerEvent) {
  if (event.pointerType === 'mouse') show()
}

function handlePointerLeave(event: PointerEvent) {
  if (event.pointerType === 'mouse') hide()
}

function handlePointerDown(event: PointerEvent) {
  if (event.pointerType === 'mouse') return
  show()
  hideTimer = setTimeout(() => (isOpen.value = false), TOUCH_DISPLAY_MS)
}

// While open, a tap or click anywhere outside the wrapper dismisses it.
watch(
  isOpen,
  (open, _previous, onCleanup) => {
    if (!open) return
    function handleOutsidePointerDown(event: PointerEvent) {
      if (!wrapperRef.value?.contains(event.target as Node)) {
        clearTimeout(hideTimer)
        isOpen.value = false
      }
    }
    document.addEventListener('pointerdown', handleOutsidePointerDown)
    onCleanup(() => document.removeEventListener('pointerdown', handleOutsidePointerDown))
  },
  { flush: 'post' },
)

// Don't leave a pending hide running after unmount.
onUnmounted(() => clearTimeout(hideTimer))
</script>

<template>
  <!--
    Focus never sets a timer, so a tap that also focuses the control
    keeps the tap's timeout.
  -->
  <span
    ref="wrapper"
    class="relative inline-flex"
    @pointerenter="handlePointerEnter"
    @pointerleave="handlePointerLeave"
    @pointerdown="handlePointerDown"
    @focusin="isOpen = true"
    @focusout="hide"
  >
    <slot />
    <span
      :id="id"
      role="tooltip"
      :hidden="!isOpen"
      class="absolute bottom-full left-0 z-10 mb-2 w-max max-w-xs rounded-md bg-slate-800 px-3 py-2 text-xs font-normal text-white shadow-lg"
    >
      {{ content }}
    </span>
  </span>
</template>
