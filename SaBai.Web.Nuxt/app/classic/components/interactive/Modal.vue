<script lang="ts">
export interface ModalProps {
  onClose?: () => void
  /**
   * Optional header title. When provided, the modal renders a titled header
   * with a "Close" button (and an "or press Esc" hint) instead of bare corner cross.
   */
  title?: string
  /**
   * Optional Tailwind max-width class controlling the modal's width.
   * Defaults to `max-w-md`.
   */
  maxWidthClassName?: string
}
</script>

<script setup lang="ts">
import { onBeforeUnmount, onMounted, useTemplateRef } from 'vue'
import { FaWindowClose } from '~/classic/icons'
import Button from '~/classic/components/interactive/Button/Button.vue'
import { hostToastsInModal } from '~/utils/toastLayer'

/**
 * A modal dialog that renders a centred modal with a backdrop. When a `title`
 * is given, it shows a titled header with a Close button; otherwise it shows a
 * close cross in the top right corner.
 * @slot default - The contents of the modal
 * @param {() => void} [onClose=()=>{}] - The function that runs when the Modal is closed or cancelled
 * @param {string} [title] - Optional header title; enables the header + Close button layout
 */
const props = withDefaults(defineProps<ModalProps>(), {
  onClose: () => {},
  title: undefined,
  maxWidthClassName: 'max-w-md',
})

const dialogRef = useTemplateRef<HTMLDialogElement>('dialog')
const toastHostRef = useTemplateRef<HTMLElement>('toastHost')
let releaseToasts: (() => void) | undefined
let openFrame: number | undefined

onMounted(() => {
  const dialog = dialogRef.value
  if (dialog) {
    openFrame = requestAnimationFrame(() => {
      dialog.showModal()
      // showModal() makes everything outside the dialog inert (top-layer
      // popovers too), so page toasters render inside it while it is open.
      if (toastHostRef.value)
        releaseToasts = hostToastsInModal(toastHostRef.value)
    })
  }
})

onBeforeUnmount(() => {
  if (openFrame !== undefined)
    cancelAnimationFrame(openFrame)
  releaseToasts?.()
  releaseToasts = undefined
})

function handleCancel(e: Event) {
  e.preventDefault()
  props.onClose()
}
</script>

<template>
  <!--
    `.self`: React only calls a dialog's onCancel/onClose for the dialog's own
    events, not for a `cancel` bubbling up from a file input inside it.
  -->
  <dialog
    ref="dialog"
    :class="[
      'inset-0 bg-white rounded-xl shadow-xl p-6 w-full fixed flex min-h-60 flex-col justify-between self-center justify-self-center backdrop:fixed backdrop:inset-0 backdrop:bg-black/50',
      maxWidthClassName,
    ]"
    @cancel.self="handleCancel"
    @close.self="props.onClose()"
    @click.stop
  >
    <div
      v-if="title"
      class="flex items-start justify-between gap-4 -mx-6 mb-4 px-6 pb-4 border-b border-slate-100"
    >
      <h2 class="flex items-center min-h-10 text-2xl font-bold tracking-tight text-slate-900">
        {{ title }}
      </h2>
      <div class="flex flex-col items-end shrink-0">
        <div class="w-28 flex items-end justify-end">
          <Button title="Close" colour="red" :on-click="() => props.onClose()" />
        </div>
        <span class="mt-1 text-xs text-slate-400">or press Esc</span>
      </div>
    </div>
    <button v-else class="absolute top-4 right-4" @click="props.onClose()">
      <FaWindowClose class="text-red-500 text-2xl hover:text-red-700" />
    </button>
    <slot />
    <!-- Out of flow so it never takes part in the dialog's flex layout; toasters are position: fixed. -->
    <div ref="toastHost" class="absolute size-0" />
  </dialog>
</template>
