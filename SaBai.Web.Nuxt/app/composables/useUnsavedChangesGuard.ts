import { useEventListener } from '@vueuse/core'
import type { Ref } from 'vue'

/**
 * Warns before unsaved input is lost.
 *
 *   const guard = useUnsavedChangesGuard(isDirty, { save: submit, discard: () => (form.value = draft.discard()) })
 *   // template: <UnsavedChangesDialog :guard="guard" />
 *
 * Leaving the page through the router opens a dialog (keep editing / discard /
 * save and leave); closing or reloading the tab shows the browser's own
 * confirmation. `save` is the form's normal submit: it counts as saved when the
 * form is no longer dirty afterwards, so a failed or invalid save keeps the
 * person on the page. `discard` puts the form back to its saved values (and
 * drops any stored draft) before leaving.
 */
export interface UnsavedChangesGuard {
  /** True while the dialog is showing. */
  open: Readonly<Ref<boolean>>
  saving: Readonly<Ref<boolean>>
  /** Whether "Save and leave" is offered. */
  canSave: boolean
  stay: () => void
  discard: () => void
  saveAndLeave: () => Promise<void>
}

export function useUnsavedChangesGuard(
  isDirty: Readonly<Ref<boolean>>,
  options: { save?: () => unknown, discard?: () => void } = {},
): UnsavedChangesGuard {
  const open = ref(false)
  const saving = ref(false)
  let settle: ((leave: boolean) => void) | undefined

  function resolve(leave: boolean) {
    open.value = false
    settle?.(leave)
    settle = undefined
  }

  /** Router guard: true lets the navigation through. */
  function confirmLeave(): Promise<boolean> | boolean {
    if (!isDirty.value)
      return true
    // A second navigation while the dialog is up replaces the first.
    settle?.(false)
    return new Promise<boolean>((done) => {
      settle = done
      open.value = true
    })
  }

  // Holds back the automatic app update (it reloads the page) while dirty.
  onScopeDispose(trackPendingWork(() => isDirty.value))

  onBeforeRouteLeave(() => confirmLeave())
  // Same page, another patient or visit.
  onBeforeRouteUpdate((to, from) => (to.path === from.path ? true : confirmLeave()))

  useEventListener(window, 'beforeunload', (event: BeforeUnloadEvent) => {
    if (!isDirty.value)
      return
    event.preventDefault()
    // Older browsers need a return value to show the prompt.
    event.returnValue = ''
  })

  return {
    open,
    saving,
    canSave: !!options.save,
    stay: () => resolve(false),
    discard() {
      options.discard?.()
      resolve(true)
    },
    async saveAndLeave() {
      if (!options.save || saving.value)
        return
      saving.value = true
      try {
        await options.save()
      }
      finally {
        saving.value = false
      }
      // Still dirty: the save failed or the form needs attention (it reports why), so stay.
      if (isDirty.value)
        resolve(false)
      else resolve(true)
    },
  }
}
